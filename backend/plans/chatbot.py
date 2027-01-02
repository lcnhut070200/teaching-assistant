"""Vietnamese teacher queries. Writes use explicit form actions, never free text."""

import re
from datetime import date, timedelta
from difflib import unified_diff

from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .calendar_rules import assigned_slots
from .chat_lookup import detail, exams, fold, roster_link, students
from .help_center import GUIDES, help_reply, help_topic
from .word_materials import MATERIAL_MAX_BYTES
from .models import (
    AcademicYear,
    Homeroom,
    Assessment,
    CalendarEvent,
    Export,
    PracticeSet,
    StudentAssignment,
    StudentRoster,
)
from .review_materials import pack_name
from .report import DAYS, identify, lesson_cells, pdf
from .views import (
    export_history,
    extra_week,
    parse_grade,
    private,
    scheduled_targets,
    state,
    week_drafts,
    week_materials,
)
from .school_calendar import teaching_monday
from .teacher_schedule import describe, occurrences, teaching_weeks
from .word_materials import open_word


REPORT_REQUEST = re.compile(
    r"\b(?:bao giang|bao cao (?:ve )?(?:bai giang|giang day|tiet day|bai day|lich day|day hoc))\b"
)
FOLLOWUP_PREFIX = {
    "exam_calendar": "lich thi",
    "students": "danh sach hoc sinh",
    "exams": "de thi",
    "classes": "danh sach lop",
    "report": "bao giang",
    "compare": "so sanh bao giang",
    "schedule": "lich",
    "missing": "chua nop",
    "results": "ket qua",
}
CONTEXT_FOLLOWUP = re.compile(
    r"(?:(?:the |vay )?con |the |vay )?(?:tuan\s*(?:\d+|sau|toi|nay|truoc)|khoi\s*\d+|lop\s*\d[\w.-]*)"
    r"(?: thi sao| nua| nhe)?[?!.]*"
)


def class_query(q):
    """Distinguish the yearly class list from classes taught on specific dates."""
    if re.search(
        r"\b(?:bao giang|bao cao bai giang|giao an|unit|ppct|ket qua|chua nop|diem|thong bao|nhac|them|xoa|huy|hoc sinh|si so|chu nhiem|bai tap|lich thi)\b",
        q,
    ):
        return ""
    if not re.search(
        r"\b(?:(?:may|bao nhieu|so luong|tong so|danh sach|liet ke|nhung|cac) (?:cac )?lop|lop (?:hoc )?(?:nao|gi)|lop (?:toi|minh) (?:dang )?(?:quan ly|phu trach))\b",
        q,
    ):
        return ""
    if re.search(
        r"\b(?:tuan\s*\d*|hom nay|ngay mai|thu (?:hai|ba|tu|nam|sau|bay|[2-7])|chu nhat|tkb|lich day|\d{1,2}/\d{1,2})\b",
        q,
    ):
        return "scheduled_classes"
    return "classes"


def schedule_link(start, code, day):
    params = {"scheduleDate": day.isoformat()} if day else {}
    if code:
        return detail(start, "students", f"Thời khóa biểu lớp {code}", code, section="schedule", **params)
    return detail(start, "home", "Thời khóa biểu của tôi", **params)


def class_names(codes):
    return ", ".join(
        sorted(codes, key=lambda c: re.sub(r"\d+", lambda n: n[0].zfill(10), c))
    )


class UnmappedWeek(ValueError):
    pass


def resolve_week(year, q, selected, requested=None):
    match = re.search(r"\btuan\s*(\d+)", q)
    if match:
        week = int(match[1])
    elif requested or any(
        x in q
        for x in (
            "tuan nay",
            "tuan sau",
            "tuan toi",
            "tuan truoc",
            "hom nay",
            "ngay mai",
        )
    ):
        today = timezone.localdate()
        offset = (
            7
            if "tuan sau" in q or "tuan toi" in q
            else -7
            if "tuan truoc" in q
            else 1
            if "ngay mai" in q
            else 0
        )
        monday = requested or today + timedelta(days=offset)
        monday -= timedelta(days=monday.weekday())
        matches = [n for n, _ in teaching_weeks(year).get(monday, [])]
        if len(matches) != 1:
            raise UnmappedWeek(
                "Chưa xác định được tuần dạy theo ngày này. Hãy nhập số tuần và kiểm tra năm học."
            )
        week = matches[0]
    else:
        if not re.fullmatch(r"[0-9]{1,2}", str(selected)):
            raise ValueError("Chọn tuần từ 1 đến 35.")
        week = int(selected)
    if not 1 <= week <= 35:
        raise ValueError("Chọn tuần từ 1 đến 35.")
    return week


def progress(year, codes, names):
    lines = []
    links = {}
    for model in (Assessment, PracticeSet, StudentAssignment):
        assignment = model is StudentAssignment
        filters = (
            {"published": True}
            if assignment
            else {"status__in": ["published", "closed"]}
        )
        items = (
            model.objects.filter(
                roster__year=year, roster__class_code__in=codes, **filters
            )
            .select_related("roster")
            .prefetch_related(
                "roster__students", "answers" if assignment else "attempts"
            )
            .order_by("-pk")
        )
        for item in items:
            pupils = {
                s.pk: s.display_name for s in item.roster.students.all() if s.active
            }
            records = (
                item.answers.all()
                if assignment
                else sorted(item.attempts.all(), key=lambda a: a.pk)
            )
            done = {
                a.student_id: a
                for a in records
                if a.student_id in pupils
                and (bool(a.answer.strip()) if assignment else a.submitted)
            }
            missing = [v for k, v in pupils.items() if k not in done]
            line = f"{item.roster.class_code} · {item.title} · {len(done)}/{len(pupils)} đã nộp"
            if model is Assessment:
                scores = [a.score for a in done.values() if a.status == "submitted"]
                if scores:
                    line += f" · TB {sum(scores) / len(scores):.2f}"
                pending = sum(a.status == "needs_review" for a in done.values())
                if pending:
                    line += f" · {pending} cần chấm"
            if missing and names:
                line += " · Chưa nộp: " + ", ".join(missing)
            lines.append(line)
            c = item.roster.class_code
            label = f"{c} · {item.title}"
            if model is Assessment:
                link = detail(year.start, f"assessments/{item.pk}", label, c)
            elif model is PracticeSet:
                link = detail(year.start, "practice", label, c, open=f"item-{item.pk}")
            else:
                link = detail(year.start, "students", f"Bài tập lớp {c}", c, section="assign")
            links[link["url"]] = link
    return lines, list(links.values())


def compare(year, week, g):
    jobs = list(
        Export.objects.filter(draft__year=year, draft__week=week, draft__grade=g)
        .exclude(result="")
        .order_by("-pk")[:2]
    )
    if len(jobs) < 2:
        return "Chưa có hai bản Word để so sánh."

    def rows(job):
        s = job.snapshot
        d = s["data"]
        return [
            s["mode"],
            d["monday"],
            *map(str, d["schedule"]),
            *[f'{r["slot"]} {r["subject"]} · {r["title"]}' for r in d.get("extras",[])],
            *map(str, d.get("holidays", [])),
            *[" ".join(lesson_cells(lesson)) for lesson in d["lessons"]],
        ]

    new, old = jobs
    diff = [
        line
        for line in unified_diff(rows(old), rows(new), n=0)
        if line.startswith(("+", "-")) and not line.startswith(("+++", "---"))
    ]
    changes = [
        k
        for k in old.snapshot["paths"].keys() | new.snapshot["paths"].keys()
        if old.snapshot["paths"].get(k) != new.snapshot["paths"].get(k)
    ]
    if changes:
        diff.append("Tệp thay đổi · " + ", ".join(sorted(changes)))
    return f"Bản #{old.pk} → #{new.pk}\n" + (
        "\n".join(diff) or "Lịch, bài, mẫu và nguồn giống nhau."
    )


def excerpts(year, g, unit, q, review):
    material = year.material_set.filter(grade=g, key=f"unit-{unit}").first()
    if not material:
        return "Chưa có giáo án Unit này."
    with material.source.open("rb") as source:
        data = source.read()
    if data.startswith(b"PK"):
        doc = open_word(data)
        pages = [
            "\n".join(
                [p.text for p in doc.paragraphs]
                + [
                    cell.text
                    for t in doc.tables
                    for row in t.rows
                    for cell in row.cells
                ]
            )
        ]
    else:
        with pdf.open(stream=data, filetype="pdf") as doc:
            pages = [p.get_text() for p in doc]
    term = re.search(r'["“](.+?)["”]', q)
    needle = (
        term[1] if term else "objectives" if review or "muc tieu" in q else "lesson"
    )
    results = []
    for i, page in enumerate(pages, 1):
        text = " ".join(page.split())
        at = fold(text).find(needle)
        if at >= 0:
            results.append(
                ("Trang " + str(i) if len(pages) > 1 else "Word")
                + " · "
                + text[at : at + 350]
            )
    if not results:
        return "Không tìm thấy cụm từ trong " + material.original
    return material.original + "\n" + "\n".join(results[:6])


@private
@require_POST
def chat(request, year, start):
    if request.FILES or request.POST.get("action"):
        raise ValueError("Dùng công cụ có xác nhận trong Trợ lý.")
    text = request.POST.get("message", "").strip()
    if not 0 < len(text) <= 2000:
        raise ValueError("Nhập câu hỏi dài tối đa 2.000 ký tự.")
    q = " ".join(fold(text).split())
    if not any(mark in q for mark in ('"', "“")):
        q = re.sub(
            r"\b(?:sang|chieu) mai\b", lambda m: m[0].split()[0] + " ngay mai", q
        )
        q = re.sub(r"^mai\b", "ngay mai", q)
        q = re.sub(r"\btuan (?:ke tiep|ke|tiep theo)\b", "tuan sau", q)
    fixes = []
    intent = ""

    def fix(page, reason, **kwargs):
        item = {"page": page, "reason": reason, **kwargs}
        if item not in fixes:
            fixes.append(item)

    week = resolve_week(None, "", request.POST.get("week", "1"))
    g = None
    code = ""

    def reply(message, tool="", details=None, **extra):
        if not details:
            if tool in ("files", "review"):
                details = [detail(start, "files", "Thư viện", grade=g)]
            elif tool == "notice":
                details = [roster_link(start, code)]
            elif tool == "calendar":
                details = [detail(start, "assistant", "Lịch và nhắc việc", open="calendar")]
        if not details and fixes:
            item = fixes[0]
            page = item["page"]
            params = {"week": week} if page in ("week", "export", "timetable", "files") else {}
            if item.get("grade"):
                params["grade"] = item["grade"]
            details = [detail(start, page, "Mở trang chi tiết", item.get("code", ""), **params)]
        if not details:
            details = [detail(start, "classes", "Danh sách lớp"),
                       detail(start, "assessments", "Đề thi"),
                       detail(start, "timetable", "Thời khóa biểu")]
        for page in dict.fromkeys(f["page"] for f in fixes):
            if page in GUIDES:
                details.append(detail(start, "help/" + page, "Hướng dẫn · " + GUIDES[page]["title"]))
        return JsonResponse(
            dict(
                message=message,
                week=week,
                grade=g,
                code=code,
                tool=tool,
                fixes=fixes,
                intent=intent,
                details=details,
                **extra,
            )
        )

    topic = help_topic(q)
    if topic:
        message, details = help_reply(topic, start, year, week, q)
        return reply(message, "help", details)
    if not year:
        fix("settings", "Chưa có năm học. Hãy chọn ngày bắt đầu và thêm lớp.")
        return reply("Cần thiết lập năm học trước khi tra cứu.")
    previous = request.POST.get("previousTool", "")
    previous = {"week": "schedule"}.get(previous, previous)
    q = q.replace("thoi khoat bieu", "tkb").replace("thoi khoa bieu", "tkb")
    q = q.replace("lop hoc ", "lop ").replace("tuan hien tai", "tuan nay")
    q = re.sub(r"\b(?:s[iy] so|so hoc sinh)\b", "si so", q)
    q = re.sub(r"\b(sang|chieu) mai\b", r"\1 ngay mai", q)
    q = re.sub(r"\b(sang|chieu) nay\b", r"\1 hom nay", q)
    q = re.sub(r"\b(?:chua gui bai|con no bai|no bai)\b", "chua nop", q)
    if re.match(r"^(?:hay |giup toi )?(?:xoa|them|sua|huy) (?:cac )?(?:hoc sinh|lop|bai thi|de thi)\b", q):
        return reply("Trợ lý chỉ tra cứu. Hãy mở trang chi tiết để chỉnh sửa.")
    lookup = re.sub(r'["“].+?["”]', '""', q)
    selection = class_query(lookup)
    if not REPORT_REQUEST.search(lookup) and not re.search(
        r"\b(?:chua nop|ket qua|diem|tien do|can cham|thong bao|nhac|lich thi|tkb)\b", lookup
    ):
        if re.search(r"\b(?:bai thi|de thi|bai kiem tra|de kiem tra|ky thi)\b", q):
            selection = "exams"
        elif re.search(r"\b(?:hoc sinh|hs|si so|danh sach lop \d\w+|em .+ (?:hoc |thuoc )?lop nao)\b", q):
            selection = "students"
        elif "chu nhiem" in q:
            selection = "homeroom"
        elif re.fullmatch(r"(?:(?:xem|tra cuu|thong tin|chi tiet) )?lop(?: hoc)?(?: (?:\d[\w.-]*|(?:cua|thuoc) (?:toi|minh|giao vien)))?[?!.]*", q):
            selection = "classes"
    followup = previous in FOLLOWUP_PREFIX and CONTEXT_FOLLOWUP.fullmatch(q)
    if followup and previous in ("students", "classes") and "tuan" in q:
        followup = False
    if selection and not followup:
        intent = selection
    elif followup:
        intent = previous
        if previous in ("students", "exams"):
            q = re.sub(r"(?: thi sao| nua| nhe)[?!.]*$", "", q)
        q = FOLLOWUP_PREFIX[previous] + " " + q
    report_request = bool(REPORT_REQUEST.search(q))
    if followup and "tuan" in q:
        previous_code = request.POST.get("previousCode")
        previous_grade = request.POST.get("previousGrade")
        if previous_code:
            if previous_code not in year.targets:
                fix("classes", "Kiểm tra mã lớp trong danh sách lớp của năm học.")
                return reply("Lớp vừa hỏi không còn trong năm học. Hãy chọn lại lớp.")
            q += " lop " + fold(previous_code)
        elif previous_grade:
            q += f" khoi {parse_grade(previous_grade)}"
    scope_text = lookup if intent in ("students", "exams") and not followup else q
    grade = re.search(r"\bkhoi\s*(\d+)", scope_text)
    g = parse_grade(grade[1]) if grade else None
    explicit = re.findall(r"\blop\s*([0-9][\w.-]*)", scope_text)
    tokens = [
        t.rstrip(".")
        for t in explicit + re.findall(r"(?<![\w.-])([0-9][a-z][\w.-]*)", scope_text)
    ]
    matches = [c for c in year.targets if fold(c) in tokens] if tokens else []
    if tokens and (len(matches) != 1 or len(set(tokens)) != 1):
        fix("classes", "Kiểm tra mã lớp trong danh sách lớp của năm học.")
        return reply("Hãy chọn một mã lớp đã thiết lập.")
    code = matches[0] if matches else ""
    if code and g and not code.startswith(str(g)):
        fix("classes", "Mã lớp và khối không khớp. Kiểm tra lại danh sách lớp.")
        return reply("Không thể xác định lớp cần tra cứu.")
    if code:
        g = int(code[0])
    codes = [
        c
        for c in year.targets
        if (not code or c == code) and (not g or c.startswith(str(g)))
    ]
    if intent in ("students", "classes", "homeroom", "exams") and not codes and (g or intent != "exams"):
        fix("classes", "Kiểm tra danh sách lớp và thêm lớp trong năm học.")
        return reply("Chưa có lớp phù hợp trong năm học này.")
    if intent == "homeroom":
        room = Homeroom.objects.filter(
            teacher=request.user, enabled=True, roster__year=year, roster__class_code__in=codes
        ).values_list("roster__class_code", flat=True).first()
        if not room:
            fix("classes", "Kiểm tra lớp chủ nhiệm trong danh sách lớp.")
            return reply("Chưa có lớp chủ nhiệm phù hợp.")
        return reply(f"Thầy cô chủ nhiệm lớp {room}.", "classes",
                     details=[detail(start, "homeroom", f"Chủ nhiệm {room}", room)])
    if intent == "students":
        message, details = students(year, codes, q, fix)
        return reply(message, "students", details)
    if intent == "classes":
        if code:
            return reply(
                f"Lớp {code} · Khối {g} · Năm học {start}–{start + 1}",
                "classes",
                [roster_link(start, code), detail(start, "assessments", f"Đề thi lớp {code}", code)],
            )
        scope = f" khối {g}" if g else ""
        return reply(
            f"Thầy cô đang quản lý {len(codes)} lớp{scope} trong năm học {start}–{start + 1}.\n{class_names(codes)}",
            "classes",
            details=[detail(start, "classes", "Danh sách lớp")] + [roster_link(start, c) for c in sorted(codes)[:12]],
        )
    requested = None
    day_match = re.search(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])", q)
    if day_match:
        d, m = map(int, day_match.groups()[:2])
        try:
            requested = date(int(day_match[3] or (start + int(m < 8))), m, d)
        except ValueError:
            raise ValueError("Ngày không hợp lệ. Hãy nhập ngày/tháng/năm.") from None
    if any(
        k in q
        for k in (
            "nhac viec",
            "nhac toi",
            "nhac minh",
            "dat lich",
            "them lich",
            "them su kien",
            "tao lich",
            "them ngay nghi",
        )
    ):
        title = re.sub(
            r"^(?:hãy |vui lòng )?(?:nhắc (?:tôi|mình|việc)|đặt lịch)\s*",
            "",
            text,
            flags=re.I,
        )
        when = requested
        if not when and ("hom nay" in q or "ngay mai" in q):
            when = timezone.localdate() + timedelta(days=int("ngay mai" in q))
        return reply(
            "Chọn ngày và xác nhận sự kiện.",
            "calendar",
            draft={
                "title": title[:200] if title != text else "",
                "starts": when.isoformat() if when else "",
                "code": code,
            },
        )
    if intent == "exams" and not requested and not re.search(
        r"\b(?:tuan\s*\d*|hom nay|ngay mai|thu (?:hai|ba|tu|nam|sau|bay|[2-7])|chu nhat)\b", scope_text
    ):
        message, details = exams(request.user, year, codes, bool(g), q, fix)
        return reply(message, "exams", details)
    activity_words = re.search(r"\b(?:hoat dong|ngoai khoa|tap huan|ken trong|lao dong|(?<!tong )(?<!phu )(?<!truong )hop|van nghe|the thao|training)\b", q)
    free = bool(re.search(r"\b(?:tiet trong|tiet nao trong|ranh|tiet nao ranh)\b", q))
    activity_lookup = activity_words and not report_request and "unit" not in q and not free

    def matches_activity(row):
        if not activity_lookup:
            return True
        keyword = activity_words[0]
        kind = {"training": "training", "tap huan": "training", "hop": "meeting",
                "lao dong": "work", "ngoai khoa": "club"}.get(keyword)
        title = fold(row["title"])
        if keyword in ("van nghe", "the thao"):
            return keyword in title
        return keyword == "hoat dong" or row["kind"] == kind or keyword in title

    selected_session = None
    sessions = set(re.findall(r"\b(?:sang|chieu)\b", q))
    if (
        len(sessions) == 1
        and not report_request
        and "unit" not in q
        and not re.search(r"\b(?:san sang|chuyen sang|doi sang)\b", q)
    ):
        selected_session = int("chieu" in sessions)
    day = re.search(r"\bthu\s*(hai|bay|ba|tu|nam|sau|[2-7])\b", q)
    offset = None
    if day:
        offset = (
            int(day[1]) - 2
            if day[1].isdigit()
            else "hai ba tu nam sau bay".split().index(day[1])
        )
    if "hom nay" in q or "ngay mai" in q:
        offset = (timezone.localdate().weekday() + int("ngay mai" in q)) % 7
    if "chu nhat" in q:
        offset = 6
    if requested:
        offset = requested.weekday()

    def activity_in_session(row):
        return matches_activity(row) and (selected_session is None or row["session"] == selected_session)

    if activity_lookup:
        if offset is None and not re.search(r"\btuan\b", q) and re.search(r"\b(?:khi nao|bao gio|ngay nao)\b", q):
            upcoming = occurrences(year, max(timezone.localdate(), date(start, 8, 1)),
                                   date(start + 1, 7, 31), code=code, grade=g)
            hits = [x for x in upcoming if activity_in_session(x)]
            when = hits[0]["date"] if hits else None
            intent = "schedule"
            return reply("\n".join(describe(x) for x in hits[:7]) or "Chưa có hoạt động phù hợp sắp tới.",
                         "week", [schedule_link(start, code, when)])
        q += " tkb"
    try:
        week = resolve_week(year, q, week, requested)
    except UnmappedWeek as exc:
        day = requested or timezone.localdate() + timedelta(days=int("ngay mai" in q))
        if "tuan sau" in q or "tuan toi" in q:
            day += timedelta(days=7)
        elif "tuan truoc" in q:
            day -= timedelta(days=7)
        if not (requested or "hom nay" in q or "ngay mai" in q):
            day -= timedelta(days=day.weekday())
            if offset is not None:
                day += timedelta(days=offset)
            end = day if offset is not None else day + timedelta(days=6)
        else:
            end = day
        extras = [x for x in occurrences(year, day, end, code=code, grade=g) if activity_in_session(x)]
        if activity_lookup and date(start, 8, 1) <= day < date(start + 1, 8, 1):
            intent = "schedule"
            return reply("\n".join(describe(x) for x in extras) or "Chưa có hoạt động ngoài PPCT phù hợp.",
                         "week", [schedule_link(start, code, day)])
        breaks = year.calendar_events.filter(from_calendar=True, starts__lte=end, ends__gte=day)
        if breaks:
            names = ", ".join(breaks.values_list("title", flat=True))
            return reply("\n".join([f"Nghỉ theo lịch năm học · {names}", *map(describe, extras)]),
                         "week", [schedule_link(start, code, day)])
        if extras and not report_request:
            intent = "schedule"
            return reply(str(exc) + "\n" + "\n".join(describe(x) for x in extras),
                         "week", [schedule_link(start, code, extras[0]["date"])])
        fix("settings", "Kiểm tra năm học và ngày bắt đầu tuần 1.")
        return reply(str(exc))
    if "thong bao" in q or (
        any(
            k in q
            for k in ("chua nop", "ket qua", "tien do", "can cham", "diem", "tinh hinh")
        )
        and not report_request
    ):
        intent = (
            "notice"
            if "thong bao" in q
            else "missing"
            if "chua nop" in q
            else "results"
        )
        if not codes:
            fix("classes", "Chưa có lớp phù hợp. Hãy tạo lớp trong năm học.")
            return reply("Chưa có lớp để tra cứu.")
        populated = set(
            StudentRoster.objects.filter(
                year=year, class_code__in=codes, students__active=True
            ).values_list("class_code", flat=True)
        )
        for c in sorted(set(codes) - populated):
            fix(
                "students",
                f"Lớp {c} chưa có học sinh đang hoạt động. Hãy bổ sung danh sách.",
                code=c,
            )
        if not populated:
            return reply("Cần danh sách học sinh trước khi tiếp tục.")
        if "thong bao" in q:
            if not code and len(populated) > 1:
                return reply(
                    "Ghi rõ lớp nhận, ví dụ “Thông báo lớp "
                    + sorted(populated)[0]
                    + "”."
                )
            code = code or sorted(populated)[0]
            return reply("Kiểm tra lớp và nội dung trước khi đăng.", "notice")
        result, related = progress(year, populated, "chua nop" in q)
        if not result:
            fix(
                "assessments",
                "Chưa có bài đã giao. Chọn đề và giao cho lớp.",
                code=code,
            )
            return reply("Chưa có dữ liệu nộp bài.")
        return reply("\n".join(result), "results", [detail(start, "results", "Kết quả", code), *related])
    unit = re.search(r"unit\s*(\d+)", q)
    review = "on tap" in q and "han" not in q
    if unit and not codes:
        fix(
            "classes",
            "Chưa có lớp thuộc khối cần tra cứu. Hãy kiểm tra năm học và khối.",
        )
        return reply("Chưa xác định được lớp.")
    if unit and ('"' in q or "“" in q or review or "muc tieu" in q or "tim" in q):
        if not g:
            raise ValueError("Hãy ghi khối và Unit của giáo án.")
        try:
            excerpt = excerpts(year, g, int(unit[1]), q, review)
        except (OSError, ValueError, KeyError, RuntimeError):
            excerpt = "Không đọc được tệp giáo án."
        if "\n" not in excerpt:
            fix(
                "files",
                f"Kiểm tra giáo án Unit {unit[1]} của khối {g}.",
                grade=g,
                category=1,
            )
        return reply(excerpt, "review" if review and "\n" in excerpt else "files")
    if intent != "exams" and not report_request and not requested and (
        re.search(r"\b(?:thoi tiet|lich su|o day|day la|bai hat)\b", q)
        or not re.search(r"\b(?:tuan\s*\d*|lich|tkb|nghi|thi|viec|han|day|tiet|hom nay|ngay mai|thu\s*[2-7]|thu|chu nhat|bao cao|word|xuat|ppct|giao an|so sanh|tai tep)\b", q)
    ):
        fixes.clear()
        return reply("Thầy cô có thể hỏi “Học sinh lớp 4A”, “Tôi quản lý mấy lớp?”, “TKB hôm nay” hoặc “Đề thi lớp 4A”.")
    report = report_request or re.search(r"\b(?:word|xuat|ppct|giao an|so sanh|tai tep)\b", q)
    exam_calendar = "lich thi" in q and not report and not re.search(
        r"\b(?:tkb|lich day|ngay nghi|lich tuan)\b", q
    )
    drafts = week_drafts(year, week)
    supplements = extra_week(year,week)
    grades = sorted({int(c[0]) for c in scheduled_targets(year)} | drafts.keys() | supplements.keys())
    monday = (
        drafts[min(drafts)].monday
        if drafts
        else teaching_monday(year, week)
    )
    if not year.first_monday and not drafts:
        fix(
            "settings",
            "Chưa có ngày bắt đầu tuần 1. Hãy cập nhật trước khi xem lịch hoặc xuất Word.",
        )
        return reply("Chưa xác định được ngày dạy.")
    if not codes:
        fix("classes", "Chưa có lớp phù hợp. Hãy thêm lớp trước khi xếp lịch.")
    elif not exam_calendar and intent != "exams" and (
        not any(not g or grade == g for grade in grades)
        or (code and not year.targets.get(code) and g not in drafts
            and not any(r["slot"][3] == code for r in supplements.get(int(code[0]), [])))
    ):
        fix("timetable", "Chưa xếp tiết dạy cho lớp hoặc khối được hỏi.")
    if len({d.monday for d in drafts.values()}) > 1:
        fix(
            "week",
            "Các khối đang có ngày bắt đầu tuần khác nhau. Hãy đồng bộ lịch trước khi xuất.",
        )
        return reply("Ngày dạy trong tuần chưa thống nhất.")
    if requested and not monday <= requested <= monday + timedelta(days=6):
        fix("week", "Ngày và tuần không khớp. Kiểm tra lịch tuần đã lưu.")
        return reply("Hãy kiểm tra ngày dạy.")
    first = monday + timedelta(days=offset or 0)
    last = first if offset is not None else monday + timedelta(days=6)
    if intent == "exams":
        message, details = exams(request.user, year, codes, bool(g), q, fix, (first, last))
        return reply(message, "exams", details)
    lines = [f"Tuần {week} · {first:%d/%m/%Y} – {last:%d/%m/%Y}"]
    library = {} if exam_calendar else week_materials(year)
    slots = []
    reports = []
    links = []
    for grade in ([] if exam_calendar else grades):
        if g and grade != g:
            continue
        plan = state(year, week, grade, drafts=drafts, materials_by_grade=library)
        off = plan.get("holidays", [])
        rows = plan["schedule"]
        pairs = (
            assigned_slots(rows, plan["lessons"], off)
            if plan["lessons"]
            else [(r, None) for r in rows]
        )
        for row, lesson in pairs:
            d, s, p, c = row
            when = plan["monday"] + timedelta(days=d)
            if c in codes and first <= when <= last:
                label = (
                    "Nghỉ"
                    if row in off
                    else " ".join(lesson_cells(lesson))
                    if lesson
                    else ""
                )
                slots.append(
                    dict(
                        date=when.isoformat(),
                        classCode=c,
                        period=p,
                        session=s,
                        off=row in off,
                        label=label,
                    )
                )
        for item in plan.get("extras", []):
            d, s, p, c = item["slot"]
            when = plan["monday"] + timedelta(days=d)
            if c in codes and first <= when <= last:
                slots.append(dict(date=when.isoformat(),classCode=c,period=p,session=s,off=False,
                                  label=item["subject"]+" · "+item["title"]))
        if not report:
            continue
        only_extra = not rows and plan.get("extras")
        missing = [f"Unit {n}" for n in plan["missing"]]
        missing.extend(pack_name(key, grade) for key in plan.get("missingPacks", []))
        reason = (
            "Đủ tài liệu môn bổ sung" if only_extra else
            "Thiếu PPCT"
            if "ppct" not in library.get(grade, {})
            else "Kiểm tra số tiết và PPCT"
            if not plan["lessons"]
            else "Thiếu giáo án " + ", ".join(missing)
            if missing
            else "Đủ tài liệu"
        )
        if plan["schedule"] and all(row in off for row in plan["schedule"]):
            fix(
                "week",
                f"Khối {grade} nghỉ toàn bộ tiết. Kiểm tra trước khi xuất báo giảng không có giáo án.",
            )
        if only_extra:
            pass
        elif "ppct" not in library.get(grade, {}):
            fix(
                "files",
                f"Thiếu PPCT khối {grade}. Hãy tải đúng tài liệu của năm học.",
                grade=grade,
                category=0,
            )
        elif not plan["lessons"]:
            expected = 2 if grade <= 2 else 4
            annual = [n for c, n in year.targets.items() if c.startswith(str(grade)) and n]
            if any(n != expected for n in annual):
                fix("timetable", f"Khối {grade} cần {expected} tiết mỗi lớp mỗi tuần. Điều chỉnh lịch dạy.")
            elif plan["saved"] and any(n != expected for n in plan["targets"].values()):
                fix("week", f"Áp dụng lịch năm học cho khối {grade} trong tuần {week}.")
            else:
                fix("files", f"Kiểm tra PPCT khối {grade} cho tuần {week}.", grade=grade, category=0)
        elif plan["missing"] or plan.get("missingPacks"):
            fix("files", f"Khối {grade} · {reason}.", grade=grade, category=1)
        if "mau" in q and not year.material_set.filter(key="template").exists():
            fix(
                "files",
                "Chưa có mẫu Word của trường. Tải mẫu hoặc chọn cách xuất mặc định.",
                grade=grade,
                category=2,
            )
        jobs = list(export_history(year, week, grade, plan)) if grade in drafts else []
        status = "chưa lưu nháp" if grade not in drafts else "đã lưu nháp"
        latest = next((job for job, current in jobs if current), None)
        if latest and latest.error:
            status = "xuất Word thất bại"
            fix("export", f"Khối {grade} xuất Word thất bại. Xem lỗi và thử lại.")
        elif latest and not latest.result:
            status = "đang tạo Word"
        for job, current in jobs:
            if job.result:
                links.append(
                    dict(
                        label=f"Khối {grade} · #{job.pk}"
                        + ("" if current else " · bản cũ"),
                        url=f"/api/exports/{job.pk}/",
                    )
                )
                if job is latest:
                    status = "đã xuất Word"
        reports.append(f"Khối {grade} · {reason} · {status}")
        if "so sanh" in q:
            comparison = compare(year, week, grade)
            reports.append(comparison)
            if comparison.startswith("Chưa"):
                fix("export", f"Khối {grade} cần hai bản Word đã tạo để so sánh.")
    slots.sort(key=lambda x: (x["date"], x["session"], x["period"]))
    events = []
    days_off = set()
    event_details = {}
    for e in year.calendar_events.filter(archived_roster=None).filter(starts__lte=last).filter(
        Q(ends__gte=first) | Q(ends=None, starts__gte=first)
    ):
        if exam_calendar and e.kind != "exam":
            continue
        if (code or g) and e.class_code and e.class_code not in [*codes, str(g)]:
            continue
        if e.kind == "holiday" and e.confirmed and not e.class_code:
            day_off = max(first, e.starts)
            while day_off <= min(last, e.ends or e.starts):
                days_off.add(day_off)
                day_off += timedelta(days=1)
        event_details["calendar"] = detail(start, "assistant", "Lịch và nhắc việc", open="calendar")
        events.append(
            f"{e.starts:%d/%m} · {e.get_kind_display()} · {e.title} {e.class_code}"
            + (" (chờ xác nhận)" if not e.confirmed else "")
        )
    for model, field, label in (
        (Assessment, "start_at", "Mở thi"),
        (Assessment, "due_at", "Hạn thi"),
        (PracticeSet, "due_at", "Hạn ôn tập"),
    ):
        if exam_calendar and model != Assessment:
            continue
        for item in model.objects.filter(
            roster__year=year,
            roster__class_code__in=codes,
            status__in=["published", "closed"],
            **{field + "__date__range": (first, last)},
        ).select_related("roster"):
            stamp = timezone.localtime(getattr(item, field))
            c = item.roster.class_code
            event_details[model, item.pk] = (
                detail(start, f"assessments/{item.pk}", f"{item.title} · {c}", c)
                if model == Assessment
                else detail(start, "practice", f"{item.title} · {c}", c, open=f"item-{item.pk}")
            )
            events.append(
                f"{stamp:%d/%m %H:%M} · {label} · {item.roster.class_code} · {item.title}"
            )
    if exam_calendar:
        intent = "exam_calendar"
        lines.extend(events or ["Chưa ghi nhận lịch thi trong khoảng này."])
        event_details.setdefault("calendar", detail(start, "assistant", "Lịch và nhắc việc", open="calendar"))
        event_details["library"] = detail(start, "assessments", "Thư viện đề thi", code)
        return reply("\n".join(lines), "exam_calendar", list(event_details.values()))
    extra = occurrences(year, first, last, code=code, grade=g)
    if selected_session is not None:
        session = selected_session
        extra = [row for row in extra if row["session"] == session]
        slots = [slot for slot in slots if slot["session"] == session]
        lines[0] += " · " + ("Chiều" if session else "Sáng")
    if extra and not codes and not report:
        fixes[:] = [f for f in fixes if f["page"] not in ("settings","classes")]
    if activity_lookup and not report:
        matches = [x for x in extra if matches_activity(x)]
        lines.extend([describe(x) for x in matches] or ["Chưa có hoạt động ngoài PPCT phù hợp."])
        lines.extend(events)
        return reply("\n".join(lines), "week", [schedule_link(start, code, first), *event_details.values()])
    selected_grades = [g] if g else grades
    week_links = [
        detail(start, "week", f"Lịch tuần {week} · Khối {grade}", week=week, grade=grade)
        for grade in selected_grades
    ]
    if any(f["page"] in ("settings", "classes", "timetable") for f in fixes) and not slots:
        week_links.clear()
    if intent == "scheduled_classes":
        taught = {slot["classCode"] for slot in slots if not slot["off"]}
        fixes[:] = [f for f in fixes if f["page"] in ("settings", "classes", "timetable", "week")]
        message = f"{lines[0]} · {len(taught)} lớp có tiết dạy."
        if taught:
            message += "\n" + class_names(taught)
        return reply(message, "classes", week_links)
    if extra or supplements or code or free or activity_words:
        week_links.append(schedule_link(start, code, first))
    if free and not report and not code and not g:
        busy = {(s["date"], s["session"], s["period"]) for s in slots if not s["off"]}
        busy.update((x["date"].isoformat(), x["session"], p) for x in extra
                    for p in range(x["first"], x["last"] + 1))
        lines.append("Tiết chưa xếp theo lịch đã lưu:")
        for i in range((last-first).days + 1):
            day = first + timedelta(days=i)
            if day in days_off:
                lines.append(f"{day:%d/%m} · Ngày nghỉ")
                continue
            if day.weekday() == 6 and first != last:
                continue
            for part in ([selected_session] if selected_session is not None else [0, 1]):
                empty = [str(p) for p in range(1, 6) if (day.isoformat(), part, p) not in busy]
                lines.append(f"{day:%d/%m} · {'Chiều' if part else 'Sáng'} · " +
                             ("Tiết " + ", ".join(empty) if empty else "Kín lịch"))
    if extra or activity_words:
        lines.append(f"{sum(not s['off'] for s in slots)} tiết dạy · {len(extra)} hoạt động ngoài PPCT")
        lines.extend(describe(x) for x in extra)
    for slot in slots:
        d = date.fromisoformat(slot["date"])
        lines.append(
            f"{DAYS[d.weekday()]} {d:%d/%m} · {'Chiều' if slot['session'] else 'Sáng'} {slot['period']} · {slot['classCode']} · {slot['label']}".rstrip(
                " ·"
            )
        )
    if not slots and not extra and not free:
        lines.append("Chưa có tiết trong khoảng này.")
    lines.extend(events or ["Chưa ghi nhận sự kiện hoặc hạn bài."])
    if report:
        lines.extend(reports)
    if (
        not report
        and re.search(r"\bbao cao\b", q)
        and not re.search(r"\b(?:lich|tkb|nghi|thi|han|tiet|day|viec)\b", q)
    ):
        fixes.clear()
        return reply(
            f"Bạn muốn xem lịch, làm báo giảng hay xem kết quả học tập? Bạn có thể nhắn “Lịch tuần {week}”, “Báo giảng tuần {week}” hoặc “Kết quả học tập”."
        )
    if (
        not report
        and not day
        and not requested
        and offset is None
        and not re.search(
            r"\b(?:tuan\s*\d*|lich|tkb|nghi|thi|viec|han|day|tiet|hom nay|ngay mai)\b",
            q,
        )
    ):
        fixes.clear()
        return reply(
            "Mình chưa hiểu yêu cầu này. Bạn có thể hỏi “Tuần sau tôi dạy lớp nào?”, “Làm giúp tôi báo giảng” hoặc “Ai chưa nộp bài?”."
        )
    intent = "compare" if "so sanh" in q else "report" if report else "schedule"
    return reply(
        "\n".join(lines),
        "report" if report and codes else "week",
        details=week_links + list(event_details.values()),
        summary=dict(slots=slots, events=events, first=first, last=last),
        links=links if report else [],
    )


@private
@transaction.atomic
def calendar(request, year, start):
    if not year:
        raise ValueError("Hãy tạo năm học trước.")
    if request.method == "POST":
        year = AcademicYear.objects.select_for_update().get(pk=year.pk)
        data = request.POST
        action = data.get("action", "add")
        if action in ("delete", "confirm"):
            if not re.fullmatch(r"[1-9][0-9]{0,17}", data.get("id", "")):
                raise ValueError("Mã sự kiện không hợp lệ.")
            item = year.calendar_events.filter(archived_roster=None).filter(pk=int(data["id"])).first()
            if not item:
                raise ValueError("Không tìm thấy sự kiện.")
            if item.from_calendar:
                raise ValueError("Hãy sửa kỳ nghỉ trong Thiết lập năm học.")
            if action == "delete":
                item.delete()
            else:
                item.confirmed = True
                item.save(update_fields=["confirmed"])
        else:
            title = data.get("title", "").strip()
            kind = data.get("kind", "other")
            scope = data.get("classCode", "")
            notes = data.get("notes", "")
            if (
                action != "add"
                or not 0 < len(title) <= 200
                or len(notes) > 2000
                or kind not in dict(CalendarEvent.TYPES)
                or scope not in ["", *year.targets, "1", "2", "3", "4", "5"]
            ):
                raise ValueError("Kiểm tra tên, loại và lớp.")
            try:
                first = date.fromisoformat(data.get("starts", ""))
                last = date.fromisoformat(data.get("ends") or first.isoformat())
            except ValueError:
                raise ValueError("Ngày không hợp lệ.") from None
            if not date(start, 8, 1) <= first <= last < date(start + 1, 8, 1):
                raise ValueError(
                    "Kiểm tra thứ tự ngày và năm học (tháng 8 đến hết tháng 7)."
                )
            year.calendar_events.create(
                title=title,
                kind=kind,
                class_code=scope,
                starts=first,
                ends=last,
                notes=notes,
                confirmed=data.get("confirmed", "true") == "true",
            )
        from .supplements import calendar_rows
        calendar_rows(year)
    return JsonResponse(
        {
            "events": [
                dict(
                    id=e.pk,
                    kind=e.get_kind_display(),
                    starts=e.starts,
                    ends=e.ends,
                    title=e.title,
                    notes=e.notes,
                    classCode=e.class_code,
                    confirmed=e.confirmed,
                    fromCalendar=e.from_calendar,
                )
                for e in year.calendar_events.filter(archived_roster=None)
            ]
        }
    )


@private
@require_POST
def inspect_material(request, year, start):
    grade = parse_grade(request.POST.get("grade", ""))
    file = request.FILES.get("file")
    if (
        not file
        or not 0 < file.size <= MATERIAL_MAX_BYTES
        or not file.name.lower().endswith((".pdf", ".docx"))
    ):
        raise ValueError("Chọn PDF hoặc DOCX tối đa 25 MB.")
    data = file.read()
    if file.name.lower().endswith(".docx") != data.startswith(b"PK\x03\x04"):
        raise ValueError("Sai định dạng tệp.")
    for kind in ("ppct", "unit", "template"):
        try:
            key, _ = identify(kind, data, grade)
        except Exception:
            continue
        return JsonResponse(dict(kind=kind, key=key))
    raise ValueError("Không đọc được tài liệu. Kiểm tra khối, cấu trúc và lớp chữ PDF.")
