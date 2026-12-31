"""Prepare one reminder at the teacher's request. Never send messages."""
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .classroom import credential, scope, selected
from .models import Assessment, PracticeSet
from .views import private


@private
@require_POST
def reminder(request, year, start):
    model = {"assessments": Assessment, "practice": PracticeSet}.get(request.POST.get("section"))
    if not model:
        raise ValueError("Hãy chọn đề thi hoặc đề ôn tập.")
    roster_scope = {"roster__" + k: v for k, v in scope(request, year).items()}
    item = selected(model.objects.filter(**roster_scope, status="published").select_related("roster"), request)
    now = timezone.now()
    if (not item or not item.roster.join_code or (item.due_at and now >= item.due_at)
            or (model is Assessment and item.start_at and now < item.start_at)):
        raise ValueError("Đề không mở cho lớp này. Hãy tải lại trang.")
    submitted = item.attempts.filter(submitted__isnull=False).values("student_id")
    missing = item.roster.students.filter(active=True).exclude(pk__in=submitted)
    data = {"join": item.roster.join_code, "title": item.title,
            "dueAt": item.due_at.isoformat() if item.due_at else None}
    if "code" in request.POST:
        pupil = missing.filter(student_code=request.POST["code"]).first()
        if not pupil:
            raise ValueError("Học sinh đã nộp bài hoặc không còn trong lớp. Hãy tải lại trang.")
        data.update(name=pupil.display_name, token=credential(item.roster, pupil))
    elif not missing.exists():
        raise ValueError("Cả lớp đã nộp bài.")
    return JsonResponse(data)
