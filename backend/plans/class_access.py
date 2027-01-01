"""Issue or retrieve a teacher's shared, read-only classroom link."""

from secrets import token_urlsafe

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.http import require_POST

from .classroom import credential, scope
from .models import AcademicYear, StudentRoster
from .views import private


@private
@require_POST
@transaction.atomic
def shared_link(request, year, start):
    # Match roster import's lock order. Recheck membership after a concurrent edit.
    locked = AcademicYear.objects.select_for_update().filter(
        teacher=request.user, start=start
    ).first()
    key = scope(request, locked)
    roster, _ = StudentRoster.objects.select_for_update().get_or_create(
        **key, defaults={"join_code": token_urlsafe(24)}
    )
    if not roster.join_code:
        roster.join_code = token_urlsafe(24)
        roster.save(update_fields=["join_code", "updated"])
    if "student" in request.POST:
        student = roster.students.filter(active=True, student_code=request.POST["student"]).first()
        if not student or str(student.pk) != request.POST.get("studentId"):
            raise ValueError("Danh sách đã thay đổi. Hãy tải lại lớp và chọn đúng học sinh.")
        return JsonResponse({"join": roster.join_code, "token": credential(roster, student)})
    return JsonResponse({"join": roster.join_code})
