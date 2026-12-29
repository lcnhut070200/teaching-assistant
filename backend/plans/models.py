from django.conf import settings
from django.db import models


class Invitation(models.Model):
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField()
    used = models.BooleanField(default=False)
    terms_version = models.CharField(max_length=32, null=True, blank=True)
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="accepted_invitations",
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
