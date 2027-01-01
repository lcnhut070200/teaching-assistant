"""Vietnamese teacher queries. Writes use explicit form actions, never free text."""

import re
import unicodedata
from datetime import date, timedelta
from difflib import unified_diff

from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .calendar_rules import assigned_slots
from .models import (
    Assessment,
    CalendarEvent,
    Export,
    PracticeSet,
    StudentAssignment,
    StudentRoster,
)
from .report import DAYS, identify, lesson_cells, pdf
from .views import (
    annual_monday,
    export_history,
    parse_grade,
    private,
    scheduled_targets,
    state,
    week_drafts,
    week_materials,
)
from .word_materials import open_word


def fold(s):
    return "".join(
        c
        for c in unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
        if not unicodedata.combining(c)
    )


REPORT_REQUEST = re.compile(
    r"\b(?:bao giang|bao cao (?:ve )?(?:bai giang|giang day|tiet day|bai day|lich day|day hoc))\b"
)
REPORT_FOLLOWUP = re.compile(
    r"(?:con |the )?(?:tuan\s*(?:\d+|sau|toi|nay|truoc)|khoi\s*\d+|lop\s*\d[\w.-]*)"
    r"(?: thi sao| nua| nhe)?[?!.]*"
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
        saved = dict(
            year.weeklydraft_set.order_by("-grade").values_list("week", "monday")
        )
        matches = [
            w
            for w in range(1, 36)
            if saved.get(w, annual_monday(year.start, w, year.first_monday)) == monday
        ]
        saved_matches = [w for w in matches if w in saved]
        if len(saved_matches) == 1:
            return saved_matches[0]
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
    return lines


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
    fixes = []

    def fix(page, reason, **kwargs):
        item = {"page": page, "reason": reason, **kwargs}
        if item not in fixes:
            fixes.append(item)

    week = resolve_week(None, "", request.POST.get("week", "1"))
    g = None
    code = ""

    def reply(message, tool="", **extra):
        return JsonResponse(
            dict(
                message=message,
                week=week,
                grade=g,
                code=code,
                tool=tool,
                fixes=fixes,
                **extra,
            )
        )

    if not year:
        fix("settings", "Chưa có năm học. Hãy chọn ngày bắt đầu và thêm lớp.")
        return reply("Cần thiết lập năm học trước khi tra cứu.")
    followup = request.POST.get(
        "previousTool"
    ) == "report" and REPORT_FOLLOWUP.fullmatch(q)
    report_request = bool(followup or REPORT_REQUEST.search(q))
    if followup and "tuan" in q:
        previous_code = request.POST.get("previousCode")
        previous_grade = request.POST.get("previousGrade")
        if previous_code:
            if previous_code not in year.targets:
                fix("settings", "Kiểm tra mã lớp trong danh sách lớp của năm học.")
                return reply("Lớp vừa hỏi không còn trong năm học. Hãy chọn lại lớp.")
            q += " lop " + fold(previous_code)
        elif previous_grade:
            q += f" khoi {parse_grade(previous_grade)}"
    grade = re.search(r"\bkhoi\s*(\d+)", q)
    g = parse_grade(grade[1]) if grade else None
    explicit = re.findall(r"\blop\s*([0-9][\w.-]*)", q)
    tokens = [
        t.rstrip(".")
        for t in explicit + re.findall(r"(?<![\w.-])([0-9][a-z][\w.-]*)", q)
    ]
    matches = [c for c in year.targets if fold(c) in tokens] if tokens else []
    if tokens and (len(matches) != 1 or len(set(tokens)) != 1):
        fix("settings", "Kiểm tra mã lớp trong danh sách lớp của năm học.")
        return reply("Hãy chọn một mã lớp đã thiết lập.")
    code = matches[0] if matches else ""
    if code and g and not code.startswith(str(g)):
        fix("settings", "Mã lớp và khối không khớp. Kiểm tra lại danh sách lớp.")
        return reply("Không thể xác định lớp cần tra cứu.")
    if code:
        g = int(code[0])
    codes = [
        c
        for c in year.targets
        if (not code or c == code) and (not g or c.startswith(str(g)))
    ]
    requested = None
    day_match = re.search(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])", q)
    if day_match:
        d, m = map(int, day_match.groups()[:2])
        try:
            requested = date(int(day_match[3] or (start + int(m < 8))), m, d)
        except ValueError:
            raise ValueError("Ngày không hợp lệ. Hãy nhập ngày/tháng/năm.") from None
    try:
        week = resolve_week(year, q, week, requested)
    except UnmappedWeek as exc:
        fix("settings", "Kiểm tra năm học và ngày bắt đầu tuần 1.")
        return reply(str(exc))
    if "thong bao" in q or (
        any(
            k in q
            for k in ("chua nop", "ket qua", "tien do", "can cham", "diem", "tinh hinh")
        )
        and not report_request
    ):
        if not codes:
            fix("settings", "Chưa có lớp phù hợp. Hãy tạo lớp trong năm học.")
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
        result = progress(year, populated, "chua nop" in q)
        if not result:
            fix(
                "assessments",
                "Chưa có bài đã giao. Chọn đề và giao cho lớp.",
                code=code,
            )
            return reply("Chưa có dữ liệu nộp bài.")
        return reply("\n".join(result), "results")
    if any(
        k in q
        for k in (
            "nhac viec",
            "them lich",
            "them su kien",
            "tao lich",
            "them ngay nghi",
        )
    ):
        return reply("Chọn ngày và xác nhận sự kiện.", "calendar")
    unit = re.search(r"unit\s*(\d+)", q)
    review = "on tap" in q and "han" not in q
    if unit and not codes:
        fix(
            "settings",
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
    drafts = week_drafts(year, week)
    library = week_materials(year)
    grades = sorted({int(c[0]) for c in scheduled_targets(year)} | drafts.keys())
    monday = (
        drafts[min(drafts)].monday
        if drafts
        else annual_monday(start, week, year.first_monday)
    )
    if not year.first_monday and not drafts:
        fix(
            "settings",
            "Chưa có ngày bắt đầu tuần 1. Hãy cập nhật trước khi xem lịch hoặc xuất Word.",
        )
        return reply("Chưa xác định được ngày dạy.")
    if not codes:
        fix("settings", "Chưa có lớp phù hợp. Hãy thêm lớp trước khi xếp lịch.")
    elif not any((not g or grade == g) for grade in grades) or (
        code and not year.targets.get(code) and g not in drafts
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
    first = monday + timedelta(days=offset or 0)
    last = first if offset is not None else monday + timedelta(days=6)
    lines = [f"Tuần {week} · {first:%d/%m/%Y} – {last:%d/%m/%Y}"]
    slots = []
    reports = []
    links = []
    for grade in grades:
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
            if (not code or code == c) and first <= when <= last:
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
        reason = (
            "Thiếu PPCT"
            if "ppct" not in library.get(grade, {})
            else "Kiểm tra số tiết và PPCT"
            if not plan["lessons"]
            else "Thiếu giáo án Unit " + ", ".join(map(str, plan["missing"]))
            if plan["missing"]
            else "Đủ tài liệu"
        )
        if plan["schedule"] and all(row in off for row in plan["schedule"]):
            fix(
                "week",
                f"Khối {grade} nghỉ toàn bộ tiết. Kiểm tra trước khi xuất báo giảng không có giáo án.",
            )
        if "ppct" not in library.get(grade, {}):
            fix(
                "files",
                f"Thiếu PPCT khối {grade}. Hãy tải đúng tài liệu của năm học.",
                grade=grade,
                category=0,
            )
        elif not plan["lessons"]:
            fix(
                "week" if plan["saved"] else "timetable",
                f"Khối {grade} chưa khớp số tiết với PPCT tuần {week}.",
            )
        elif plan["missing"]:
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
    for e in year.calendar_events.filter(starts__lte=last).filter(
        Q(ends__gte=first) | Q(ends=None, starts__gte=first)
    ):
        if (code or g) and e.class_code and e.class_code not in [*codes, str(g)]:
            continue
        events.append(
            f"{e.starts:%d/%m} · {e.get_kind_display()} · {e.title} {e.class_code}"
            + (" (chờ xác nhận)" if not e.confirmed else "")
        )
    for model, field, label in (
        (Assessment, "start_at", "Mở thi"),
        (Assessment, "due_at", "Hạn thi"),
        (PracticeSet, "due_at", "Hạn ôn tập"),
    ):
        for item in model.objects.filter(
            roster__year=year,
            roster__class_code__in=codes,
            status__in=["published", "closed"],
            **{field + "__date__range": (first, last)},
        ).select_related("roster"):
            stamp = timezone.localtime(getattr(item, field))
            events.append(
                f"{stamp:%d/%m %H:%M} · {label} · {item.roster.class_code} · {item.title}"
            )
    for slot in slots:
        d = date.fromisoformat(slot["date"])
        lines.append(
            f"{DAYS[d.weekday()]} {d:%d/%m} · {'Chiều' if slot['session'] else 'Sáng'} {slot['period']} · {slot['classCode']} · {slot['label']}".rstrip(
                " ·"
            )
        )
    if not slots:
        lines.append("Chưa có tiết trong khoảng này.")
    lines.extend(events or ["Chưa ghi nhận sự kiện hoặc hạn bài."])
    lines.extend(reports)
    report = report_request or re.search(
        r"\b(?:word|xuat|ppct|giao an|so sanh|tai tep)\b", q
    )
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
    return reply(
        "\n".join(lines),
        "report" if report and codes else "week",
        summary=dict(slots=slots, events=events, first=first, last=last),
        links=links if report else [],
    )


@private
def calendar(request, year, start):
    if not year:
        raise ValueError("Hãy tạo năm học trước.")
    if request.method == "POST":
        data = request.POST
        action = data.get("action", "add")
        if action in ("delete", "confirm"):
            if not re.fullmatch(r"[1-9][0-9]{0,17}", data.get("id", "")):
                raise ValueError("Mã sự kiện không hợp lệ.")
            item = year.calendar_events.filter(pk=int(data["id"])).first()
            if not item:
                raise ValueError("Không tìm thấy sự kiện.")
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
                )
                for e in year.calendar_events.all()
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
        or not 0 < file.size <= 25 * 1024 * 1024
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
