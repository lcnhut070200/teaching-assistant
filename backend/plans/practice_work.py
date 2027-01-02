"""Class links expose titles only. Private links unlock practice and feedback."""
from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from .accounts import error
from .assessments import questions, rows
from .classroom import credential, selected, text_field
from .models import PracticeAnswer, StudentRoster
from .bonus import DEFAULT_RULES, best_result, reward


def validate_choice(q, row):
    choices = {o.pk:o.correct for o in q.options.all()}
    picks = row.get("selected")
    if (not isinstance(picks,list) or not picks or
        any(type(x) is not int or x not in choices for x in picks)
        or len(set(picks)) != len(picks)
        or (q.kind=="single_choice" and len(picks)!=1)):
        raise ValueError
    correct = {k for k,v in choices.items() if v}
    return picks, correct


def grade(practice, student, data, key):
    pending = {q.pk: q for q in practice.questions.all()}
    answers = []
    for row in data:
        pk = row.get("question")
        if type(pk) is not int or pk not in pending:
            raise ValueError
        q = pending.pop(pk)
        picks, correct = validate_choice(q, row)
        answers.append(PracticeAnswer(question=q,selected=picks,awarded=q.points if correct == set(picks) else 0))
    if pending or not answers:
        raise ValueError
    attempt=practice.attempts.create(student=student,request_id=key,submitted=timezone.now(),
        score=sum(a.awarded for a in answers),max_score=sum(a.question.points for a in answers))
    for answer in answers:
        answer.attempt=attempt
    PracticeAnswer.objects.bulk_create(answers)


def student_set(item,student):
    status='expired' if item.status=='published' and item.due_at and item.due_at<=timezone.now() else item.status
    result={'id':item.pk,'title':item.title,'instructions':item.instructions,'status':status,
            'dueAt':item.due_at.isoformat() if item.due_at else None}
    if not student:
        return result
    attempts=item.attempts.filter(student=student,submitted__isnull=False)
    completed = list(attempts.order_by("-pk"))
    if item.bonus_enabled:
        result["bonusRules"] = item.bonus_rules or DEFAULT_RULES
        result["bonus"] = reward(best_result(completed), item.bonus_rules)
    result["attempts"] = len(completed)
    result["history"] = [
        dict(attemptNo=len(completed)-i, submittedAt=a.submitted.isoformat(),
             status="submitted", score=a.score, maxScore=a.max_score)
        for i, a in enumerate(completed)
    ]
    latest = completed[0] if completed else None
    if status=='published' or latest:
        result['questions']=questions(item)
    if latest:
        qs={q.pk:q for q in item.questions.all()}
        result['latest']={'score':latest.score,'maxScore':latest.max_score,'answers':[
            {'question':a.question_id,'selected':a.selected,'awarded':a.awarded,
             'explanation':qs[a.question_id].explanation,
             'correct':[o.pk for o in qs[a.question_id].options.all() if o.correct]}
            for a in latest.answers.all()]}
    return result


@never_cache
@require_POST
@transaction.atomic
def practice_attempt(request):
    join=text_field(request,"join",64)
    roster=StudentRoster.objects.select_for_update(of=("self",)).select_related("year").filter(join_code=join).first()
    if not join or not roster or roster.class_code not in roster.year.targets:
        return error("Liên kết lớp không còn hiệu lực.",404)
    token=request.POST.get("token","")
    student=None
    if token:
        student=next((s for s in roster.students.filter(active=True) if len(token)==64 and constant_time_compare(credential(roster,s),token)),None)
        if not student:
            return error("Liên kết cá nhân không còn hiệu lực.",403)
    sets=roster.practice_sets.filter(status__in=["published","closed"]).prefetch_related("questions__options").order_by("-pk")
    action=request.POST.get("action","read")
    if action in ("check", "submit"):
        if not student:
            return error("Dùng liên kết cá nhân để luyện tập.", 403)
        item = selected(sets.select_for_update(), request)
        if not item:
            return error("Không tìm thấy bộ đề.", 404)
        closed = item.status != "published" or (item.due_at and item.due_at <= timezone.now())
        if action == "check":
            if closed:
                return error("Bộ đề đã đóng hoặc hết hạn.")
            try:
                row, = rows(request, "answers")
                pk = row.get("question")
                question = next((q for q in item.questions.all() if q.pk == pk), None)
                if type(pk) is not int or not question:
                    raise ValueError
                picks, correct = validate_choice(question, row)
            except ValueError:
                return error("Chọn đáp án hợp lệ cho câu hỏi.")
            return JsonResponse({"checked": {
                "question": pk,
                "correct": correct == set(picks),
                "correctOptions": sorted(correct),
                "explanation": question.explanation,
            }})
        key=text_field(request,"requestId",64)
        if not key:
            return error("Thiếu mã lượt làm bài.")
        if not item.attempts.filter(student=student,request_id=key).exists():
            if closed:
                return error("Bộ đề đã đóng hoặc hết hạn.")
            try:
                grade(item,student,rows(request,"answers"),key)
            except ValueError:
                return error("Chọn đáp án hợp lệ cho từng câu.")
    elif action!="read":
        return error("Thao tác không hợp lệ.")
    return JsonResponse({"sets":[student_set(item,student) for item in sets]})
