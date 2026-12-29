from django.conf import settings
from django.db import models


class Invitation(models.Model):
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField()
    used = models.BooleanField(default=False)
    terms_version = models.CharField(max_length=32, null=True, blank=True)
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="accepted_invitations",
    )


class AcademicYear(models.Model):
    reserves = models.JSONField(default=dict)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    start = models.PositiveSmallIntegerField()
    school = models.CharField(max_length=150)
    name = models.CharField(max_length=150)
    schedule = models.JSONField()
    targets = models.JSONField(default=dict)
    first_monday = models.DateField(null=True, blank=True)

    class Meta:
        unique_together = ("teacher", "start")


class WeeklyDraft(models.Model):
    holidays = models.JSONField(default=list)
    reserves = models.JSONField(default=list)
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    week = models.PositiveSmallIntegerField()
    grade = models.PositiveSmallIntegerField(default=4)
    monday = models.DateField()
    notes = models.TextField(blank=True)
    schedule = models.JSONField()
    targets = models.JSONField(default=dict)

    class Meta:
        unique_together = ("year", "week", "grade")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(grade__range=(1, 5)), name="weekly_grade_range"
            )
        ]


class Material(models.Model):
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    grade = models.PositiveSmallIntegerField(null=True, default=4)
    key = models.CharField(max_length=32)
    original = models.CharField(max_length=255)
    source = models.FileField(upload_to="sources/")
    curriculum = models.JSONField(default=dict)

    class Meta:
        unique_together = ("year", "grade", "key")
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(key="template", grade__isnull=True)
                    | (
                        ~models.Q(key="template")
                        & models.Q(grade__isnull=False, grade__range=(1, 5))
                    )
                ),
                name="material_grade_scope",
            ),
            models.UniqueConstraint(
                fields=["year"],
                condition=models.Q(key="template"),
                name="year_template",
            ),
        ]


class Export(models.Model):
    draft = models.ForeignKey(WeeklyDraft, on_delete=models.CASCADE)
    snapshot = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)
    started = models.DateTimeField(null=True)
    result = models.FileField(upload_to="exports/", blank=True)
    error = models.TextField(blank=True)


class Submission(models.Model):
    """Teacher-confirmed delivery of a specific file, retained after cancellation."""

    draft = models.ForeignKey(WeeklyDraft, on_delete=models.CASCADE)
    export = models.ForeignKey(Export, on_delete=models.CASCADE)
    marked_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["draft"],
                condition=models.Q(ended_at__isnull=True),
                name="one_current_submission_per_draft",
            ),
        ]


class StudentRoster(models.Model):
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    class_code = models.CharField(max_length=32)
    updated = models.DateTimeField(auto_now=True)
    join_code = models.CharField(max_length=64, unique=True, null=True)
    version = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["year", "class_code"], name="unique_student_roster"
            )
        ]


class Student(models.Model):
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="students"
    )
    student_code = models.CharField(max_length=64)
    display_name = models.CharField(max_length=150)
    group = models.CharField(max_length=64, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["roster", "student_code"], name="unique_roster_student_code"
            )
        ]
        ordering = ["student_code", "display_name"]


class StudentImport(models.Model):
    roster = models.ForeignKey(StudentRoster, on_delete=models.CASCADE)
    token = models.CharField(max_length=64, unique=True)
    before_rows = models.JSONField(default=list)
    counts = models.JSONField(default=dict)
    mode = models.CharField(max_length=16, default="merge")
    filename = models.CharField(max_length=255, blank=True)
    created = models.DateTimeField(auto_now_add=True)


class StudentAssignment(models.Model):
    roster = models.ForeignKey(StudentRoster, on_delete=models.CASCADE)
    title = models.CharField(max_length=200)
    prompt = models.TextField(max_length=10000)
    created = models.DateTimeField(auto_now_add=True)
    published = models.BooleanField(default=True)


class StudentAnswer(models.Model):
    assignment = models.ForeignKey(
        StudentAssignment, on_delete=models.CASCADE, related_name="answers"
    )
    student = models.ForeignKey(Student, on_delete=models.CASCADE)
    answer = models.TextField(max_length=10000, blank=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["assignment", "student"], name="unique_student_answer"
            )
        ]
