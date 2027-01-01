"""Read-only lookups within the authenticated teacher's selected year."""

import re
import unicodedata
from urllib.parse import urlencode

from django.db.models import Q
from django.utils import timezone

from .assessments import summary
from .models import Assessment, Student
from .question_drafts import library


def fold(s):
    return "".join(
        c
        for c in unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
        if not unicodedata.combining(c)
    )


def detail(start, page, label, code="", **kwargs):
    params = {"year": start}
    if code:
        params["class"] = code
    params.update(kwargs)
    return {"label": label, "url": f"/{page}?{urlencode(params)}"}


def roster_link(start, code, student=None):
    link = detail(start, "students", f"Lớp {code}", code, section="roster")
    if student:
        link["label"] = f"{student.display_name} · {code} · {student.student_code}"
        link["url"] += f"#student-{student.pk}"
    return link


def student_term(q):
    quoted = re.search(r'["“](.+?)["”]', q)
    if quoted:
        return quoted[1]
    q = re.sub(r"\b(?:lop|khoi)\s*\d[\w.-]*|\b\d[a-z][\w.-]*", "", q)
    q = " ".join(q.strip(" ?!.,:").split())
    # Only strip phrases around the search term. Minh, Dang and Thu are names.
    marker = re.search(r"\b(?:hoc sinh|hs|si so)\b", q) or re.search(r"\b(?:em|ban)\b", q)
    if not marker:
        return ""
    term = q[marker.end():].strip()
    term = re.sub(r"^(?:co ten la|co ten|ten la|ten|ma so|ma|la)\s+", "", term)
    term = re.sub(r"(?:^| )(?:(?:dang )?hoc |thuoc |o |hoc o )?lop (?:nao|gi)$", "", term)
    term = re.sub(r"(?:^| )(?:trong|thuoc|o|cua|nhe|voi|giup toi|giup minh)$", "", term)
    if term in ("thuoc giao vien", "thuoc toi", "thuoc minh", "toi dang day", "cua thay co"):
        return ""
    if term != "minh" and re.fullmatch(
        r"(?:(?:cua |ma )?(?:toi|minh|thay co|giao vien)\s*)?"
        r"(?:(?:dang )?(?:quan ly|phu trach|day)\s*)?"
        r"(?:hien tai|nam nay|nao|la bao nhieu|bao nhieu|co bao nhieu|gom nhung ai|lop)?",
        term,
    ):
        return ""
    return term.strip()


def students(year, codes, q, fix):
    term = student_term(q)
    rows = (
        Student.objects.filter(roster__year=year, roster__class_code__in=codes, active=True)
        .select_related("roster")
        .only("display_name", "student_code", "roster__class_code")
        .order_by("roster__class_code", "student_code")
    )
    counts = dict.fromkeys(codes, 0)
    hits = []
    total = 0
    for s in rows.iterator():
        counts[s.roster.class_code] += 1
        if not term or term == fold(s.student_code) or term in fold(s.display_name):
            total += 1
            if total <= 10:
                hits.append(s)
    missing = [c for c in codes if not counts[c]]
    for c in missing:
        fix("students", f"Lớp {c} chưa có học sinh đang hoạt động. Hãy bổ sung danh sách.", code=c)
    links = [roster_link(year.start, c) for c in codes[:10]]
    if len(codes) > 10:
        links.append(detail(year.start, "classes", "Tất cả lớp"))
    if not hits:
        return ("Không tìm thấy học sinh phù hợp." if any(counts.values())
                else "Chưa có danh sách học sinh đang hoạt động."), links
    lines = [f"Tìm thấy {total} học sinh." if term else f"Đã ghi nhận {total} học sinh đang hoạt động."]
    if missing:
        lines.append("Chưa đủ dữ liệu ở lớp " + ", ".join(missing) + ".")
    listing = len(codes) == 1 or re.search(r"\b(?:danh sach|liet ke|tat ca|nhung ai)\b", q)
    counting = re.search(r"\b(si so|bao nhieu|may|so luong)\b", q)
    if term or (listing and not counting):
        links = [roster_link(year.start, s.roster.class_code, s) for s in hits]
        lines.extend(link["label"] for link in links)
        if total > 10:
            lines.append("Hiển thị 10 kết quả đầu tiên. Hãy tìm theo tên hoặc mã để thu hẹp.")
        if len(codes) == 1:
            links.append(roster_link(year.start, codes[0]))
        elif total > 10:
            links.append(detail(year.start, "classes", "Xem theo lớp"))
    else:
        lines.extend(f"{c} · {n} học sinh" for c, n in counts.items() if n)
    return "\n".join(lines), links


STATUS = {"draft": "Nháp", "published": "Đang mở", "closed": "Đã đóng",
          "expired": "Hết hạn", "scheduled": "Sắp mở"}


def exams(teacher, year, codes, scope, q, fix, dates=None):
    tests = Assessment.objects.filter(
        roster__year=year, roster__class_code__in=codes
    ).select_related("roster").order_by("-pk")
    drafts = library(teacher, "assessment").defer("questions", "instructions")
    if scope:
        drafts = drafts.filter(target_class__in=codes)
    if dates:
        tests = tests.filter(Q(start_at__date__range=dates) | Q(due_at__date__range=dates))
        drafts = drafts.none()
    wanted = next((k for k, v in STATUS.items() if fold(v) in q), None)
    title = re.search(r'["“](.+?)["”]', q)
    if not title:
        title = re.search(
            r"(?:de thi|bai thi|bai kiem tra|de kiem tra) (?:co ten la |ten )?(.+?)(?= lop | khoi |[?!.]*$)",
            q,
        )
        if title and re.search(
            r"\b(?:cua|toi|lop|khoi|da|dang|nhap|het han|sap|hom nay|ngay|tuan|thu|chu nhat|nao|trong|hien co|duoc giao|gan day)\b|\d+/\d+|\b\d[a-z]",
            title[1],
        ):
            title = None
    total = 0
    matches = []
    for items, draft in ((tests, False), (drafts, True)):
        for item in items.iterator():
            status = "draft" if draft else summary(item)["status"]
            if (wanted and status != wanted) or (title and title[1] not in fold(item.title)):
                continue
            total += 1
            if total > 10:
                continue
            code = "" if draft else item.roster.class_code
            label = f"{item.title} · {code or 'Thư viện'} · {STATUS[status]}"
            if item.start_at:
                label += f" · Mở {timezone.localtime(item.start_at):%d/%m/%Y %H:%M}"
            if item.due_at:
                label += f" · Hạn {timezone.localtime(item.due_at):%d/%m/%Y %H:%M}"
            matches.append(detail(year.start, f"assessments/{item.pk}", label, code))
    code = codes[0] if scope and len(codes) == 1 else ""
    if not matches:
        if not wanted and not title and not dates:
            fix("assessments", "Chưa có đề thi. Hãy tạo hoặc giao đề cho lớp.", code=code)
        message = "Không tìm thấy đề thi phù hợp."
    else:
        message = f"Tìm thấy {total} đề thi."
        if total > 10:
            message += " Hiển thị 10 đề đầu tiên."
        message += "\n" + "\n".join(link["label"] for link in matches)
    if dates:
        message = f"Mở hoặc đến hạn từ {dates[0]:%d/%m} đến {dates[1]:%d/%m/%Y} · " + message
    return message, matches + [detail(year.start, "assessments", "Thư viện đề thi", code)]
