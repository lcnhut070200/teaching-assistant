"""Immutable class tests with private, resumable student attempts."""

import json
from datetime import datetime
from uuid import UUID

from django.db import transaction
from django.db.models import Count, F, Q
from django.http import JsonResponse
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from .accounts import error
from .classroom import credential, scope, selected, text_field
from .models import (
    Assessment,
    AssessmentOption,
    AssessmentQuestion,
    RetakeGrant,
    StudentRoster,
)
from .views import private


def rows(request, field):
    try:
        data = json.loads(request.POST.get(field, "[]"))
    except (ValueError, RecursionError):
        data = None
    if (
        not isinstance(data, list)
        or len(data) > 200
        or not all(isinstance(x, dict) for x in data)
    ):
        raise ValueError("Dữ liệu không hợp lệ. Mỗi đề tối đa 200 câu.")
    return data


def clean(text, limit):
    if not isinstance(text, str) or len(text) > limit or "\x00" in text:
        raise ValueError(f"Kiểm tra văn bản, tối đa {limit} ký tự.")
    text.encode()
    return text.strip()


def questions(test, teacher=False):
    result = []
    for q in test.questions.all():
        item = dict(id=q.pk, prompt=q.prompt, kind=q.kind, points=q.points, options=[])
        if teacher:
            item["explanation"] = q.explanation
        for opt in q.options.all():
            option = dict(id=opt.pk, text=opt.text)
            if teacher:
                option["correct"] = opt.correct
            item["options"].append(option)
        result.append(item)
    return result


def validate(data, publish):
    if publish and not data:
        raise ValueError("Thêm ít nhất một câu hỏi trước khi mở đề.")
    for i, q in enumerate(data, 1):
        kind = q.get("kind")
        q["prompt"] = clean(q.get("prompt", ""), 10000)
        q["explanation"] = clean(q.get("explanation", ""), 5000)
        if not isinstance(kind, str) or kind not in dict(AssessmentQuestion.TYPES) or (publish and not q["prompt"]):
            raise ValueError(f"Câu {i}: kiểm tra loại câu và nội dung.")
        points = q.setdefault("points", 1)
        if type(points) is not int or not 1 <= points <= 100:
            raise ValueError(f"Câu {i}: nhập số điểm nguyên từ 1 đến 100.")
        options = q.setdefault("options", [])
        if (
            not isinstance(options, list)
            or len(options) > 20
            or (kind == "short_text" and options)
        ):
            raise ValueError(f"Câu {i}: kiểm tra lựa chọn, tối đa 20.")
        correct = 0
        for opt in options:
            if (
                not isinstance(opt, dict)
                or type(opt.setdefault("correct", False)) is not bool
            ):
                raise ValueError(f"Câu {i}: lựa chọn không hợp lệ.")
            opt["text"] = clean(opt.get("text", ""), 2000)
            if publish and not opt["text"]:
                raise ValueError(f"Câu {i}: nhập nội dung từng lựa chọn.")
            correct += opt["correct"]
        if (
            publish
            and kind != "short_text"
            and (
                len(options) < 2
                or not correct
                or (kind == "single_choice" and correct != 1)
            )
        ):
            raise ValueError(
                f"Câu {i}: thêm ít nhất hai lựa chọn và chọn đúng số đáp án."
            )


def draft(test, request):
    test.title = clean(request.POST.get("title", ""), 200)
    test.instructions = clean(request.POST.get("instructions", ""), 10000)
    if not test.title:
        return error("Nhập tên bài kiểm tra.", field="title")
    data = rows(request, "questions")
    validate(data, False)
    test.save()
    test.questions.all().delete()
    for pos, q in enumerate(data, 1):
        question = test.questions.create(
            position=pos,
            kind=q["kind"],
            prompt=q["prompt"],
            points=q["points"],
            explanation=q["explanation"],
        )
        AssessmentOption.objects.bulk_create(
            [
                AssessmentOption(
                    question=question,
                    position=j,
                    text=opt["text"],
                    correct=opt["correct"],
                )
                for j, opt in enumerate(q["options"], 1)
            ]
        )


def summary(test):
    status = "expired" if test.status == "published" and test.due_at and test.due_at <= timezone.now() else test.status
    return dict(id=test.pk, title=test.title, instructions=test.instructions, status=status, dueAt=test.due_at.isoformat() if test.due_at else None)


def grant_retake(test, request):
    # The teacher and student endpoints both lock the roster before writing.
    code = clean(request.POST.get("code", ""), 64)
    student = test.roster.students.filter(student_code=code, active=True).first()
    if not student:
        return error("Không tìm thấy học sinh trong lớp.", 404)
    try:
        key = UUID(request.POST.get("requestId", ""))
    except ValueError:
        return error("Mã yêu cầu không hợp lệ.", field="requestId")
    reason = clean(request.POST.get("reason", ""), 500)
    expires = None
    if request.POST.get("expiresAt"):
        try:
            expires = datetime.fromisoformat(request.POST["expiresAt"])
            if timezone.is_naive(expires):
                raise ValueError
            expires = expires.astimezone(timezone.get_default_timezone())
        except (ValueError, OverflowError):
            return error("Hạn bắt đầu không hợp lệ.", field="expiresAt")
    previous = test.retake_grants.filter(request_id=key).first()
    if previous:
        if (previous.student_id, previous.reason, previous.expires) != (student.pk, reason, expires):
            return error("Mã yêu cầu đã dùng cho lượt làm lại khác.", 409)
        return
    now = timezone.now()
    if summary(test)["status"] != "published":
        return error("Bài kiểm tra đã đóng.")
    if expires and (expires <= now or (test.due_at and expires > test.due_at)):
        return error("Chọn hạn bắt đầu trong tương lai và không sau hạn nộp.", field="expiresAt")
    latest = test.attempts.filter(student=student).order_by("-attempt_no").first()
    if not latest or latest.status != "submitted":
        return error("Chỉ cấp lượt làm lại sau khi chấm xong.")
    if request.POST.get("attemptNo", "1") != str(latest.attempt_no):
        return error("Lượt làm bài đã thay đổi. Hãy cập nhật danh sách.", 409)
    if test.retake_grants.filter(student=student, used_at=None).filter(
        Q(expires=None) | Q(expires__gt=now)
    ).exists():
        return error("Học sinh đã có lượt làm lại.", 409)
    test.retake_grants.create(student=student, request_id=key, expires=expires, reason=reason)


def grant_state(grant, now):
    if not grant:
        return "none"
    if grant.used_at:
        return "used"
    return "expired" if grant.expires and grant.expires <= now else "available"


@private
@transaction.atomic
def assessments(request, year, start):
    if request.method == "GET" and request.GET.get("all") == "1":
        if not year:
            return JsonResponse({"items": []})
        tests = Assessment.objects.filter(
            roster__year=year, roster__class_code__in=year.targets,
        ).select_related("roster").annotate(
            question_count=Count("questions", distinct=True),
            submitted_count=Count("attempts", distinct=True, filter=Q(
                attempts__submitted__isnull=False, attempts__student__active=True,
                attempts__student__roster_id=F("roster_id"),
            )),
        ).order_by("-pk")
        return JsonResponse({"items": [dict(
            **summary(test), classCode=test.roster.class_code,
            questions=test.question_count, submissions=test.submitted_count,
        ) for test in tests]})
    roster = (
        StudentRoster.objects.select_for_update().filter(**scope(request, year)).first()
    )
    if not roster:
        if request.method == "GET":
            return JsonResponse({"assessments": []})
        return error("Hãy nhập danh sách học sinh trước.")
    tests = roster.assessment_set.select_for_update().order_by("-pk")
    if request.method == "POST":
        action = request.POST.get("action")
        test = (
            Assessment(roster=roster)
            if action == "create"
            else selected(tests, request)
        )
        if not test:
            return error("Không tìm thấy bài kiểm tra.", 404)
        if action == "grant_retake":
            invalid = grant_retake(test, request)
            if invalid:
                return invalid
        elif action in ("create", "update") and test.status == "draft":
            invalid = draft(test, request)
            if invalid:
                return invalid
        elif action == "publish" and test.status == "draft":
            try:
                validate(questions(test, True), True)
            except ValueError as exc:
                return error(str(exc), field="questions")
            test.published = timezone.now()
            test.status = "published"
            test.save()
        elif action == "close" and test.status == "published":
            test.closed = timezone.now()
            test.status = "closed"
            test.save()
        else:
            return error("Thao tác không phù hợp với trạng thái đề.")
    result = []
    now = timezone.now()
    for test in tests.prefetch_related("questions__options", "attempts__student", "retake_grants"):
        grants = {g.student_id: g for g in sorted(test.retake_grants.all(), key=lambda g: g.pk)}
        attempts = []
        for a in test.attempts.all():
            if not a.student.active or a.student.roster_id != roster.pk:
                continue
            grant = grants.get(a.student_id)
            attempts.append(dict(
                code=a.student.student_code, attemptNo=a.attempt_no,
                status=a.status, score=a.score, maxScore=a.max_score,
                retakeStatus=grant_state(grant, now),
                retakeExpiresAt=grant.expires.isoformat() if grant and grant.expires else None,
            ))
        result.append(dict(**summary(test), questions=questions(test, True), attempts=attempts))
    students = [{"code": s.student_code, "name": s.display_name}
                for s in roster.students.filter(active=True)]
    return JsonResponse({"assessments": result, "students": students})


def store_answers(attempt, data, submit):
    by_id = {q.pk: q for q in attempt.assessment.questions.all()}
    seen = set()
    for row in data:
        key = row.get("question")
        if type(key) is not int or key not in by_id or key in seen:
            raise ValueError("Kiểm tra mã câu hỏi.")
        seen.add(key)
        q = by_id[key]
        picks = row.get("selected", [])
        response = clean(row.get("response", ""), 10000)
        options = {o.pk: o.correct for o in q.options.all()}
        if (
            not isinstance(picks, list)
            or any(type(x) is not int or x not in options for x in picks)
            or len(picks) != len(set(picks))
            or (q.kind == "single_choice" and len(picks) > 1)
            or (q.kind != "short_text" and response)
        ):
            raise ValueError("Kiểm tra lựa chọn trong từng câu.")
        answer, _ = attempt.answers.get_or_create(question=q)
        answer.selected = picks
        answer.response = response
        answer.save()
    if not submit:
        return
    written = False
    for q in by_id.values():
        answer, _ = attempt.answers.get_or_create(question=q)
        if q.kind == "short_text":
            answer.review = "needs_review"
            written = True
        elif set(answer.selected) == {o.pk for o in q.options.all() if o.correct}:
            answer.awarded = q.points
            attempt.score += q.points
        answer.save()
    attempt.status = "needs_review" if written else "submitted"
    attempt.submitted = timezone.now()
    attempt.save()


@never_cache
@require_POST
def attempts(request):
    try:
        with transaction.atomic():
            return student_action(request)
    except ValueError:
        return error("Kiểm tra nội dung và lựa chọn trong từng câu.")


def student_action(request):
    join = text_field(request, "join", 64)
    roster = (
        StudentRoster.objects.select_for_update(of=("self",))
        .select_related("year")
        .filter(join_code=join)
        .first()
    )
    if not join or not roster or roster.class_code not in roster.year.targets:
        return error("Liên kết lớp không còn hiệu lực.", 404)
    token = request.POST.get("token", "")
    pupil = None
    if token:
        pupil = next(
            (
                s
                for s in roster.students.filter(active=True)
                if len(token) == 64
                and constant_time_compare(credential(roster, s), token)
            ),
            None,
        )
        if not pupil:
            return error("Liên kết cá nhân không còn hiệu lực.", 403)
    tests = roster.assessment_set.filter(status__in=["published", "closed"]).order_by(
        "-pk"
    )
    action = request.POST.get("action", "read")
    if action != "read":
        if not pupil:
            return error("Cần liên kết cá nhân để làm bài.", 403)
        test = selected(tests.prefetch_related("questions__options"), request)
        if not test or action not in ("start", "submit", "save"):
            return error("Không tìm thấy bài kiểm tra.", 404)
        attempt = test.attempts.filter(student=pupil).order_by("-attempt_no").first()
        if attempt and action in ("save", "submit") and str(attempt.attempt_no) != request.POST.get("attemptNo", "1"):
            return error("Phiên làm bài đã thay đổi. Vui lòng tải lại trang.",409)
        if attempt and attempt.submitted and action == "submit":
            pass  # Network retry of the same completed attempt.
        elif attempt and attempt.submitted and action == "save":
            return error("Bài làm đã nộp.")
        elif test.status != "published" or (test.due_at and test.due_at <= timezone.now()):
            return error("Bài kiểm tra đã đóng.")
        else:
            if attempt and attempt.submitted and action == "start":
                if request.POST.get("attemptNo") != str(attempt.attempt_no):
                    return error("Phiên làm bài đã thay đổi. Vui lòng tải lại trang.",409)
                grant = RetakeGrant.objects.select_for_update().filter(assessment=test, student=pupil, used_at__isnull=True).filter(Q(expires__isnull=True)|Q(expires__gt=timezone.now())).order_by("-pk").first()
                if not grant or attempt.status != "submitted":
                    return error("Chưa được phép làm lại bài kiểm tra.",403)
                attempt = test.attempts.create(student=pupil, attempt_no=attempt.attempt_no + 1, max_score=sum(q.points for q in test.questions.all()))
                grant.used_at = timezone.now()
                grant.save(update_fields=["used_at"])
            elif not attempt:
                if action != "start":
                    return error("Hãy bắt đầu làm bài.")
                attempt = test.attempts.create(
                    student=pupil, attempt_no=1, max_score=sum(q.points for q in test.questions.all())
                )
            if action != "start":
                store_answers(attempt, rows(request, "answers"), action == "submit")
    result = {test.pk: summary(test) for test in tests}
    if pupil:
        current = (
            pupil.assessmentattempt_set.filter(assessment__in=tests).order_by("assessment_id","-attempt_no").distinct("assessment_id")
            .select_related("assessment")
            .prefetch_related("answers", "assessment__questions__options")
        )
        grants = {g.assessment_id: g for g in pupil.retake_grants.filter(
            assessment__in=tests
        ).order_by("pk")}
        now = timezone.now()
        for at in current:
            item = result[at.assessment_id]
            grant = grants.get(at.assessment_id)
            available = (item["status"] == "published" and at.status == "submitted"
                         and grant_state(grant, now) == "available")
            item["attempt"] = dict(
                status=at.status,
                attemptNo=at.attempt_no,
                retakeAvailable=available,
                retakeExpiresAt=grant.expires.isoformat() if available and grant.expires else None,
                answers=[
                    dict(
                        question=a.question_id, selected=a.selected, response=a.response
                    )
                    for a in at.answers.all()
                ],
            )
            item["questions"] = questions(at.assessment)
    return JsonResponse({"assessments": list(result.values())})
