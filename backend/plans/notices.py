"""In-app delivery to an explicitly reviewed list of active teachers."""
from hashlib import sha256
import json
import unicodedata

from django.contrib.auth import get_user_model
from django.core import signing
from django.db.models import Count
from django.http import JsonResponse
from django.utils import timezone

from .accounts import error
from .models import AccountEvent, Notice, NoticeDelivery, SchoolGroup

User = get_user_model()
SALT = "plans.notice.preview"
CHANGED = "Danh sách hoặc nội dung đã thay đổi. Hãy tải lại và xem trước lần nữa."


def school_group(name):
    name = unicodedata.normalize("NFC", " ".join(name.split()))
    if not name:
        return None
    if not name.isprintable() or len(name) > 150:
        raise ValueError
    return SchoolGroup.objects.get_or_create(normalized=name.casefold(), defaults={"name": name})[0]


def summary(operator):
    draft = Notice.objects.filter(author=operator, sent=None).values(
        "id", "title", "body", "selection", "version").first()
    history = Notice.objects.filter(sent__isnull=False).annotate(
        reads=Count("deliveries__read_at")).order_by("-sent").values(
            "id", "title", "sent", "recalled", "recipient_count", "reads", "author__username")
    return {"draft": draft, "history": list(history)}


def audience(ids, lock=False):
    teachers = User.objects.filter(pk__in=ids, is_active=True, is_staff=False, is_superuser=False)
    if lock:
        # Account classification and role changes also lock the user first.
        # Fetch related records after the lock, with a fresh statement snapshot.
        list(teachers.select_for_update().order_by("pk").values_list("pk", flat=True))
    return list(teachers.order_by("pk").values_list(
        "pk", "username", "first_name", "last_name", "teacherrecord__school_group_id",
        "teacherrecord__tags"))


def stamp(notice, people):
    data = [notice.pk, notice.author_id, notice.version, people]
    return sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def event(operator, action, notice):
    AccountEvent.objects.create(actor=operator.pk, action=action,
                                target=f"Thông báo #{notice.pk} · {notice.recipient_count} người")


def manage(operator, data, action):
    # Called from the verified admin portal inside a transaction.
    if not operator.is_superuser:
        return error("Chỉ quản trị cấp cao được quản lý thông báo.", 403)
    notices = Notice.objects.select_for_update()
    pk = int(data.get("id", "0"))
    if not 0 <= pk <= 2**63 - 1:
        raise ValueError
    if action == "recall":
        item = notices.filter(pk=pk, sent__isnull=False).first()
        if not item or data.get("confirm") != str(pk):
            return error("Hãy xác nhận thông báo cần thu hồi.")
        if not item.recalled:
            item.recalled = timezone.now()
            item.save(update_fields=["recalled"])
            event(operator, "Thu hồi thông báo", item)
        return JsonResponse({"ok": True})

    item = notices.filter(pk=pk, author=operator).first() if pk else None
    if action == "send":
        if not item:
            return error(CHANGED, 409)
        try:
            proof = signing.loads(data.get("preview", ""), salt=SALT, max_age=600)
        except signing.BadSignature:
            return error("Bản xem trước đã hết hạn hoặc không hợp lệ. Hãy xem trước lại.", 409)
        if not isinstance(proof, list) or len(proof) != 2 or proof[0] != item.pk:
            return error(CHANGED, 409)
        if item.sent:
            return JsonResponse({"ok": True, "alreadySent": True})
        if not item.selection:
            return error(CHANGED, 409)
        people = audience(item.selection, lock=True)
        if len(people) != len(item.selection) or proof[1] != stamp(item, people):
            return error(CHANGED, 409)
        item.sent = timezone.now()
        item.recipient_count = len(people)
        # Deliveries become the sole source of recipients. Deleting a teacher
        # also removes their delivery without leaving an ID in sent drafts.
        recipients = item.selection
        item.selection = []
        item.save(update_fields=["sent", "recipient_count", "selection"])
        NoticeDelivery.objects.bulk_create([
            NoticeDelivery(notice=item, teacher_id=pk) for pk in recipients
        ])
        event(operator, "Gửi thông báo", item)
        return JsonResponse({"ok": True})

    if action not in ("draft", "preview"):
        raise ValueError
    title, body = data.get("title", "").strip(), data.get("body", "").strip()
    if len(title) > 150 or len(body) > 4000 or not title.isprintable() or "\x00" in body:
        return error("Tiêu đề tối đa 150 ký tự, nội dung tối đa 4.000 ký tự.")
    raw = data.get("recipients", "[]")
    if len(raw) > 200000:
        raise ValueError
    try:
        ids = json.loads(raw)
    except RecursionError as exc:
        raise ValueError from exc
    if not isinstance(ids, list) or any(type(i) is not int or not 1 <= i <= 2147483647 for i in ids):
        raise ValueError
    ids = sorted(set(ids))
    if action == "preview" and not (title and body and ids):
        return error("Nhập tiêu đề, nội dung và chọn ít nhất một giáo viên.")
    if not title and not body and not ids:
        return error("Hãy nhập nội dung hoặc chọn người nhận.")
    people = audience(ids)
    if len(people) != len(ids):
        return error(CHANGED, 409)
    if pk:
        if not item or item.sent or item.version != int(data.get("version", "0")):
            return error(CHANGED, 409)
        item.version += 1
    else:
        if notices.filter(author=operator, sent=None).exists():
            return error(CHANGED, 409)
        item = Notice(author=operator)
    item.title, item.body, item.selection = title, body, ids
    item.save()
    result = {"id": item.pk, "version": item.version}
    if action == "preview":
        result["preview"] = signing.dumps([item.pk, stamp(item, people)], salt=SALT)
        result["recipients"] = [
            {"id": p[0], "username": p[1], "name": f"{p[2]} {p[3]}".strip()} for p in people
        ]
    return JsonResponse(result)


def inbox(request):
    deliveries = NoticeDelivery.objects.filter(
        teacher=request.user, notice__recalled=None, notice__sent__isnull=False)
    if request.method == "POST":
        raw = request.POST.get("read", "")
        if not raw.isascii() or not raw.isdigit() or len(raw) > 18:
            return error("Chọn một thông báo.")
        delivery = deliveries.filter(pk=int(raw)).first()
        if not delivery:
            return error("Thông báo không còn khả dụng.", 404)
        deliveries.filter(pk=delivery.pk, read_at=None).update(read_at=timezone.now())
    if request.GET.get("notices") == "count":
        return JsonResponse({"unread": deliveries.filter(read_at=None).count()})
    return JsonResponse({"items": list(deliveries.order_by("-notice__sent").values(
        "id", "read_at", "notice__title", "notice__body", "notice__sent"))})
