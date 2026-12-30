"""Publish class-wide notices and retain a teacher-only withdrawal timeline."""

from uuid import UUID

from django.db import transaction
from django.http import JsonResponse
from django.utils import timezone

from .accounts import error
from .classroom import notice_data, scope, selected, text_field
from .models import StudentRoster
from .views import private


@private
@transaction.atomic
def announcements(request, year, start):
    roster = (
        StudentRoster.objects.select_for_update().filter(**scope(request, year)).first()
    )
    if not roster:
        raise ValueError("Hãy nhập danh sách học sinh trước.")
    items = roster.announcements.order_by("-published_at", "-pk")
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "publish":
            title = text_field(request, "title", 200)
            body = text_field(request, "body", 5000)
            if not title or not body:
                raise ValueError("Nhập tiêu đề và nội dung thông báo.")
            try:
                key = UUID(text_field(request, "requestId", 64))
            except ValueError:
                return error("Mã yêu cầu không hợp lệ.", field="requestId")
            item, created = roster.announcements.get_or_create(
                request_id=str(key), defaults={"title": title, "body": body}
            )
            if not created and (item.title != title or item.body != body):
                return error("Mã yêu cầu đã được sử dụng cho thông báo khác.", 409)
        elif action == "withdraw":
            item = selected(items, request)
            if not item:
                return error("Không tìm thấy thông báo.", 404)
            if not item.withdrawn_at:
                item.withdrawn_at = timezone.now()
                item.save(update_fields=["withdrawn_at"])
        else:
            raise ValueError("Thao tác không hợp lệ.")
    return JsonResponse(
        {
            "announcements": [
                {
                    **notice_data(item),
                    "withdrawnAt": item.withdrawn_at.isoformat()
                    if item.withdrawn_at
                    else None,
                }
                for item in items
            ]
        }
    )
