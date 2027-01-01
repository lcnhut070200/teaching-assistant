"""Synthetic fixtures for the isolated browser checks."""

from uuid import uuid4

from django.utils import timezone

from plans.classroom import credential
from plans.models import Assessment, PracticeSet, StudentRoster


def seed_tasks(year):
    roster = StudentRoster.objects.create(
        year=year, class_code="1B", join_code="sample-only"
    )
    student = roster.students.create(student_code="01", display_name="An")
    exam = Assessment.objects.create(
        roster=roster,
        title="Basic communication",
        show_score=True,
        score_on_grade=True,
        show_answers=True,
        duration_minutes=45,
        status="published",
        published=timezone.now(),
        share_id=uuid4(),
    )
    items = [
        ("single_choice", "Choose the colour.", ["Blue", "Book", "Desk", "Chair"]),
        ("multiple_choice", "Choose two fruits.", ["Book", "Apple", "Orange", "Desk"]),
    ]
    for i, (kind, prompt, choices) in enumerate(items):
        question = exam.questions.create(position=i, kind=kind, prompt=prompt)
        for n, label in enumerate(choices):
            question.options.create(
                position=n, text=label, correct=label in {"Blue", "Apple", "Orange"}
            )
    practice = PracticeSet.objects.create(
        roster=roster, title="Practice English", status="published"
    )
    question = practice.questions.create(
        position=1, prompt="Choose a colour.", kind="single_choice"
    )
    for i, label in enumerate(items[0][2]):
        question.options.create(position=i, text=label, correct=i == 0)
    return {"token": credential(roster, student), "shareId": str(exam.share_id)}
