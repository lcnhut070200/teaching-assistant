"""Validate a paper gradebook before committing the teacher-approved rows."""
import csv
from collections import Counter
from io import StringIO

from django.core import signing
from django.utils import timezone

from .accounts import error
from .models import PaperResult

SALT = "paper.csv.v1"
REQUIRED = {"student_code", "score", "max_score", "comment"}


def read_rows(upload, questions):
    if not upload or not upload.name.lower().endswith(".csv") or upload.size > 2 * 1024 * 1024:
        raise ValueError("Chọn tệp CSV tối đa 2 MB.")
    try:
        text = upload.read().decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("CSV phải dùng mã hóa UTF-8.") from None
    if "\x00" in text:
        raise ValueError("CSV chứa ký tự không hợp lệ.")
    reader = csv.reader(StringIO(text, newline=""), strict=True)
    answers = {f"answer_{q.pk}": q.pk for q in questions}
    try:
        headers = next(reader, [])
        if len(headers) != len(set(headers)):
            raise ValueError("CSV có cột bị lặp.")
        if not REQUIRED <= set(headers) <= REQUIRED.union(answers):
            raise ValueError("CSV cần các cột student_code, score, max_score, comment và answer_<id> tùy chọn.")
        rows = []
        for values in reader:
            if not values:
                continue
            if len(rows) >= 500:
                raise ValueError("CSV tối đa 500 dòng.")
            if len(headers) != len(values):
                raise ValueError(f"Dòng {reader.line_num} có số cột không khớp tiêu đề.")
            rows.append((reader.line_num, dict(zip(headers, (v.strip() for v in values)))))
    except csv.Error:
        raise ValueError(f"Kiểm tra định dạng CSV ở dòng {reader.line_num}.") from None
    if not rows:
        raise ValueError("CSV không có dữ liệu.")
    return rows, {h: answers[h] for h in headers if h in answers}


def roster_state(roster, assessment):
    students = {s.student_code: s for s in roster.students.filter(active=True)}
    results = {r.student_id: r for r in PaperResult.objects.filter(
        assessment=assessment, student__roster=roster, student__active=True
    )}
    return students, results


def csv_preview(upload, roster, assessment, questions):
    rows, columns = read_rows(upload, questions)
    students, results = roster_state(roster, assessment)
    counts = Counter(raw["student_code"].upper() for _, raw in rows)
    maximum = sum(q.points for q in questions)
    preview, changes = [], []
    for number, raw in rows:
        code = raw["student_code"].upper()
        student = students.get(code)
        previous = results.get(student.pk) if student else None
        errors = []
        if not student:
            errors.append("Mã học sinh không thuộc lớp hoặc đã ngừng học.")
        if counts[code] > 1:
            errors.append("Mã học sinh trùng trong tệp.")
        if any(value.startswith(("=", "+", "-", "@")) for value in raw.values()):
            errors.append("CSV không được chứa công thức.")
        score = raw["score"]
        if not (score.isascii() and score.isdigit() and len(score) <= 5 and int(score) <= maximum):
            errors.append(f"Nhập điểm nguyên từ 0 đến {maximum}.")
        if maximum < 1 or raw["max_score"] != str(maximum):
            errors.append(f"Cột max_score phải bằng {maximum}.")
        if len(raw["comment"]) > 1000:
            errors.append("Nhận xét tối đa 1.000 ký tự.")
        answers = {qid: raw[h] for h, qid in columns.items()}
        if any(len(value) > 2000 for value in answers.values()):
            errors.append("Đáp án tối đa 2.000 ký tự.")
        preview.append({
            "row": number, "code": code, "name": student.display_name if student else "",
            "score": int(score) if not errors else score, "maxScore": maximum,
            "comment": raw["comment"], "existing": previous is not None,
            "answers": [{"question": k, "answer": v} for k, v in answers.items()],
            "errors": errors, "status": "error" if errors else "ready",
        })
        if not errors:
            changes.append([student.pk, previous.updated.isoformat() if previous else "",
                            int(score), raw["comment"], list(answers.items())])
    token = ""
    if len(changes) == len(rows):
        token = signing.dumps({
            "assessment": assessment.pk, "roster": roster.pk, "version": roster.version,
            "total": maximum, "changes": changes,
        }, salt=SALT, compress=True)
    return {"rows": preview, "token": token, "ready": bool(token)}


def confirm_csv(request, roster, assessment):
    # paper() already holds the same roster lock used by manual entry and roster edits.
    if request.POST.get("approved") != "yes":
        return error("Hãy xác nhận bản xem trước.")
    try:
        data = signing.loads(request.POST.get("token", ""), salt=SALT, max_age=900)
    except (signing.BadSignature, ValueError):
        return error("Bản xem trước không hợp lệ hoặc hết hạn. Hãy xem trước lại.")
    if (data["assessment"], data["roster"]) != (assessment.pk, roster.pk):
        return error("CSV không thuộc lớp hoặc bài kiểm tra này.")
    if data["version"] != roster.version:
        return error("Danh sách lớp đã thay đổi. Hãy xem trước lại.", 409)
    students, existing = roster_state(roster, assessment)
    active = {s.pk for s in students.values()}
    inserts, updates = [], []
    now = timezone.now()
    for student_id, version, score, comment, answers in data["changes"]:
        if student_id not in active:
            return error("Danh sách lớp đã thay đổi. Hãy xem trước lại.", 409)
        old = existing.get(student_id)
        merged = {a["question"]: a["answer"] for a in old.answers} if old else {}
        merged.update(answers)
        combined = [{"question": k, "answer": v} for k, v in merged.items()]
        if old and (old.score, old.max_score, old.comment, old.answers) == (
            score, data["total"], comment, combined
        ):
            continue  # Retrying after a lost response must not change timestamps.
        if version != (old.updated.isoformat() if old else ""):
            return error("Kết quả đã thay đổi. Hãy xem trước lại.", 409)
        result = old or PaperResult(assessment=assessment, student_id=student_id)
        result.score, result.max_score = score, data["total"]
        result.comment, result.answers = comment, combined
        result.updated = now
        (updates if old else inserts).append(result)
    PaperResult.objects.bulk_create(inserts)
    PaperResult.objects.bulk_update(updates, ["score", "max_score", "comment", "answers", "updated"])
