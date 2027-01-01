"""Immutable class tests with private, resumable student attempts."""

import json
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from django.db import transaction
from django.db.models import Count, F, Q
from django.http import JsonResponse
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from .accounts import error
from .classroom import credential, scope, selected, text_field
from .question_drafts import VISIBILITY, set_visibility
from .models import (
    Assessment,
    AssessmentOption,
    AssessmentQuestion,
    RetakeGrant,
    StudentRoster,
)
from .views import private
from .question_drafts import library, locked_draft, save_draft, set_schedule, validate_deadline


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


def questions(test, teacher=False, reveal=False):
    result = []
    for q in test.questions.all():
        item = dict(id=q.pk, prompt=q.prompt, kind=q.kind, points=q.points, options=[])
        if teacher or reveal:
            item["explanation"] = q.explanation
        for opt in q.options.all():
            option = dict(id=opt.pk, text=opt.text)
            if teacher or reveal:
                option["correct"] = opt.correct
            item["options"].append(option)
        result.append(item)
    return result


def validate(data, publish, *, exam=False):
    if publish and not data:
        raise ValueError("Thêm ít nhất một câu hỏi trước khi mở đề.")
    for i, q in enumerate(data, 1):
        kind = q.get("kind")
        q["prompt"] = clean(q.get("prompt", ""), 10000)
        q["explanation"] = clean(q.get("explanation", ""), 5000)
        if not isinstance(kind, str) or kind not in dict(AssessmentQuestion.TYPES) or ((publish or exam) and not q["prompt"]):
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
            if (publish or exam) and not opt["text"]:
                raise ValueError(f"Câu {i}: nhập nội dung từng lựa chọn.")
            correct += opt["correct"]
        if exam and kind != "short_text":
            boolean = kind == "single_choice" and [o["text"] for o in options] == ["Đúng", "Sai"]
            if not boolean and len(options) != 4:
                raise ValueError(f"Câu {i}: nhập đủ 4 đáp án A, B, C, D.")
            if kind == "single_choice" and correct != 1:
                raise ValueError(f"Câu {i}: chọn một đáp án đúng.")
            if kind == "multiple_choice" and correct < 2:
                raise ValueError(f"Câu {i}: chọn ít nhất hai đáp án đúng.")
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
    validate(data, False, exam=True)
    set_schedule(request, test)
    write_questions(test, data)


def write_questions(test, data):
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
    now = timezone.now()
    status = test.status
    if status == "published" and test.due_at and test.due_at <= now:
        status = "expired"
    elif status == "published" and test.start_at and test.start_at > now:
        status = "scheduled"
    return dict(id=test.pk, title=test.title, instructions=test.instructions, status=status,
                startAt=test.start_at.isoformat() if test.start_at else None,
                dueAt=test.due_at.isoformat() if test.due_at else None,
                durationMinutes=test.duration_minutes,
                requireFullscreen=test.require_fullscreen, blockTabSwitch=test.block_tab_switch,
                maxViolations=test.max_violations,
                **{key: getattr(test, field) for key, field in VISIBILITY.items()})


def timed_end(test, attempt):
    end = test.due_at
    if test.duration_minutes:
        limit = attempt.started + timedelta(minutes=test.duration_minutes)
        end = min(end, limit) if end else limit
    return end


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
    share_reason = request.POST.get("shareReason") == "1"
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
        if (previous.student_id, previous.reason, previous.expires, previous.share_reason) != (student.pk, reason, expires, share_reason):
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
    test.retake_grants.create(student=student, request_id=key, expires=expires, reason=reason, share_reason=share_reason)


def grant_state(grant, now):
    if not grant:
        return "none"
    if grant.used_at:
        return "used"
    return "expired" if grant.expires and grant.expires <= now else "available"


@private
@transaction.atomic
def assessments(request, year, start):
    if request.method == "POST" and request.POST.get("action") == "share":
        if request.GET.get("class"):
            item = selected(Assessment.objects.select_for_update().filter(
                roster__year=year, roster__class_code=request.GET["class"]
            ), request) if year else None
        else:
            item = locked_draft(request.user, "assessment", request.POST.get("id", ""))
        if not item:
            return error("Không tìm thấy đề thi.", 404)
        if not item.share_id:
            item.share_id = uuid4()
            item.save(update_fields=["share_id"])
        return JsonResponse({"shareId": item.share_id})
    if request.method == "GET" and request.GET.get("all") == "1":
        drafts = [dict(item.payload(), questions=len(item.questions), sortTime=item.updated.timestamp())
                  for item in library(request.user, "assessment")]
        if not year:
            return JsonResponse({"items": drafts})
        tests = Assessment.objects.filter(
            roster__year=year, roster__class_code__in=year.targets,
        ).select_related("roster").annotate(
            question_count=Count("questions", distinct=True),
            submitted_count=Count("attempts", distinct=True, filter=Q(
                attempts__submitted__isnull=False, attempts__student__active=True,
                attempts__student__roster_id=F("roster_id"),
            )),
        ).order_by("-pk")
        return JsonResponse({"items": drafts + [dict(
            **summary(test), classCode=test.roster.class_code, sortTime=test.created.timestamp(),
            questions=test.question_count, submissions=test.submitted_count,
        ) for test in tests]})
    if not request.GET.get("class"):
        published = ""
        saved_id = published_id = None
        if request.method == "POST":
            action = request.POST.get("action")
            if action == "create":
                saved_id = save_draft(request, "assessment").pk
            elif action == "release":
                item = locked_draft(request.user, "assessment", request.POST.get("id", ""))
                set_visibility(request, item)
                item.save(update_fields=VISIBILITY.values())
            elif action == "delete":
                locked_draft(request.user, "assessment", request.POST.get("id", "")).delete()
            elif action in ("update", "publish"):
                item = locked_draft(request.user, "assessment", request.POST.get("id", ""))
                if action == "update":
                    saved_id = save_draft(request, "assessment", item).pk
                else:
                    code = request.POST.get("classCode", "")
                    if not year or code not in year.targets:
                        return error("Chọn lớp trước khi mở đề cho học sinh.", field="classCode")
                    roster = StudentRoster.objects.select_for_update().filter(
                        year=year, class_code=code
                    ).first()
                    if not roster or not roster.students.filter(active=True).exists():
                        return error("Hãy nhập danh sách học sinh trước khi mở đề cho lớp.")
                    validate(item.questions, True, exam=True)
                    validate_deadline(item)
                    test = Assessment(roster=roster, share_id=item.share_id, title=item.title, instructions=item.instructions,
                                      status="published", published=timezone.now(),
                                      start_at=item.start_at, due_at=item.due_at,
                                      duration_minutes=item.duration_minutes,
                                      require_fullscreen=item.require_fullscreen,
                                      block_tab_switch=item.block_tab_switch,
                                      max_violations=item.max_violations,
                                      **{field: getattr(item, field) for field in VISIBILITY.values()})
                    write_questions(test, item.questions)
                    item.delete()
                    published = code
                    published_id = test.pk
            else:
                raise ValueError("Thao tác không hợp lệ.")
        return JsonResponse({"assessments": [d.payload() for d in library(request.user, "assessment")],
                             "students": [], "publishedClass": published,
                             "savedId": saved_id, "publishedId": published_id})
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
                validate(questions(test, True), True, exam=True)
                validate_deadline(test)
            except ValueError as exc:
                return error(str(exc), field="questions")
            test.published = timezone.now()
            test.status = "published"
            test.save()
        elif action == "release" and test.status in ("published", "closed"):
            set_visibility(request, test)
            test.save(update_fields=VISIBILITY.values())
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
                id=a.pk, code=a.student.student_code, attemptNo=a.attempt_no, violations=a.violations,
                status=a.status, score=a.score, maxScore=a.max_score,
                duration=max(0, int((a.submitted - a.started).total_seconds())) if a.submitted else None,
                retakeStatus=grant_state(grant, now),
                retakeExpiresAt=grant.expires.isoformat() if grant and grant.expires else None,
            ))
        result.append(dict(**summary(test), shareId=test.share_id, classCode=roster.class_code, targetClass=roster.class_code,
                           questions=questions(test, True), attempts=attempts))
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
        elif test.status == "published" and test.start_at and test.start_at > timezone.now():
            return error("Chưa đến giờ làm bài.")
        elif test.status != "published" or (test.due_at and test.due_at <= timezone.now()):
            return error("Bài kiểm tra đã đóng.")
        else:
            if attempt and not attempt.submitted:
                deadline = timed_end(test, attempt)
                if deadline and deadline <= timezone.now():
                    return error("Đã hết thời gian làm bài.")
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
                submit = action == "submit"
                if test.require_fullscreen or test.block_tab_switch:
                    # A retry of the same browser event must not increment twice.
                    raw = request.POST.get("violations", "0")
                    if raw not in {str(n) for n in range(11)}:
                        raise ValueError
                    attempt.violations = max(attempt.violations, min(int(raw), test.max_violations))
                    submit = submit or attempt.violations >= test.max_violations
                    if not submit:
                        attempt.save(update_fields=["violations"])
                store_answers(attempt, rows(request, "answers"), submit)
    result = {test.pk: summary(test) for test in tests}
    if pupil:
        attempts = (pupil.assessmentattempt_set.filter(assessment__in=tests)
                    .order_by("assessment_id", "-attempt_no")
                    .select_related("assessment").prefetch_related("answers", "assessment__questions__options"))
        grants = {}
        used = {}
        for grant in pupil.retake_grants.filter(assessment__in=tests).order_by("pk"):
            grants[grant.assessment_id] = grant
            if grant.used_at:
                used.setdefault(grant.assessment_id, []).append(grant)
        now = timezone.now()
        for at in attempts:
            item = result[at.assessment_id]
            test = at.assessment
            # An individual attempt timeout must never release the exam key.
            ended = test.status == "closed" or bool(test.due_at and test.due_at <= now)
            graded = bool(at.submitted and at.status == "submitted")
            visible = graded and test.show_score and (ended or test.score_on_grade)
            grant = grants.get(at.assessment_id)
            if at.submitted:
                row = dict(attemptNo=at.attempt_no, submittedAt=at.submitted.isoformat(), status=at.status)
                if visible:
                    row.update(score=at.score, maxScore=at.max_score)
                if ended and graded and test.show_feedback:
                    row["feedback"] = [
                        dict(question=a.question_id, comment=a.comment)
                        for a in at.answers.all() if a.comment
                    ]
                reasons = used.get(at.assessment_id, [])
                if 2 <= at.attempt_no <= len(reasons) + 1:
                    prior = reasons[at.attempt_no - 2]
                    if prior.share_reason:
                        row["reason"] = prior.reason
                item.setdefault("history", []).append(row)
            if "attempt" in item:
                continue
            available = (item["status"] == "published" and at.status == "submitted"
                         and grant_state(grant, now) == "available")
            deadline = timed_end(at.assessment, at)
            if not at.submitted and deadline and deadline <= now and item["status"] == "published":
                item["status"] = "expired"
            item["attempt"] = dict(
                endsAt=deadline.isoformat() if deadline else None,
                status=at.status,
                startedAt=at.started.isoformat() if at.started else None,
                attemptNo=at.attempt_no, violations=at.violations,
                retakeAvailable=available,
                retakeExpiresAt=grant.expires.isoformat() if available and grant.expires else None,
                answers=[
                    dict(
                        question=a.question_id, selected=a.selected, response=a.response
                    )
                    for a in at.answers.all()
                ],
            )
            if available and grant.share_reason:
                item["attempt"]["retakeReason"] = grant.reason
            if visible:
                item["attempt"].update(score=at.score, maxScore=at.max_score)
            reveal = graded and test.show_answers and (ended or test.answers_on_grade)
            item["questions"] = questions(test, reveal=reveal)
            if reveal and not test.show_explanations:
                for question in item["questions"]:
                    question.pop("explanation", None)
    return JsonResponse({"assessments": list(result.values()), "serverNow": timezone.now().isoformat()})

@never_cache
@require_POST
def shared_exam(request):
    """Resolve a teacher's link without exposing roster tokens or draft content."""
    try:
        key = UUID(request.POST.get("shareId", ""))
    except ValueError:
        return error("Liên kết không hợp lệ.", 400)
    test = Assessment.objects.filter(roster__class_code__isnull=False, share_id=key, status__in=["published", "closed"]).first()
    if not test:
        return error("Đề chưa mở hoặc liên kết không còn hiệu lực.", 404)
    data = summary(test)
    return JsonResponse({k: data[k] for k in ("id", "title", "status", "startAt", "dueAt", "durationMinutes")})
