from django.conf import settings
from django.db import models


class Invitation(models.Model):
    school_group = models.ForeignKey("SchoolGroup", null=True, on_delete=models.PROTECT)
    digest = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=150, blank=True, db_default="")
    campaign = models.CharField(max_length=150, blank=True, db_default="")
    school = models.CharField(max_length=150, blank=True, db_default="")
    max_uses = models.PositiveIntegerField(null=True, default=50, db_default=1)
    use_count = models.PositiveIntegerField(default=0, db_default=0)
    disabled = models.BooleanField(default=False, db_default=False)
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


class SchoolProfile(models.Model):
    teacher = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    locality = models.CharField(max_length=150, blank=True)
    school = models.CharField(max_length=150, blank=True)


class AcademicYear(models.Model):
    calendar = models.JSONField(default=dict, db_default={})
    archived = models.BooleanField(default=False, db_default=False)
    calendar_revision = models.PositiveIntegerField(default=0, db_default=0)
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
    archived_empty = models.BooleanField(default=False, db_default=False)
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


class CalendarEvent(models.Model):
    """Teacher-owned dates surfaced by the assistant and calendar views."""
    from_calendar = models.BooleanField(default=False, db_default=False)
    TYPES = [("exam", "Lịch thi"), ("holiday", "Ngày nghỉ"), ("meeting", "Cuộc họp"), ("reminder", "Nhắc việc"), ("other", "Sự kiện khác")]
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE, related_name="calendar_events")
    kind = models.CharField(max_length=16, choices=TYPES, default="other")
    title = models.CharField(max_length=200)
    starts = models.DateField()
    ends = models.DateField(null=True, blank=True)
    class_code = models.CharField(max_length=32, blank=True)
    archived_roster = models.ForeignKey("StudentRoster", null=True, on_delete=models.CASCADE)
    notes = models.TextField(max_length=2000, blank=True)
    confirmed = models.BooleanField(default=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["starts", "pk"]
        indexes = [models.Index(fields=["year", "starts"], name="plans_calend_year_6f7b1a_idx")]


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
    # Only active rosters own a code. NULL frees the code without changing the
    # identity referenced by pupils, assessments, attempts and attendance.
    class_code = models.CharField(max_length=32, null=True)
    archived_code = models.CharField(max_length=32, blank=True, default="", db_default="")
    archived_at = models.DateTimeField(null=True)
    archived_schedule = models.JSONField(default=dict, db_default={})
    updated = models.DateTimeField(auto_now=True)
    join_code = models.CharField(max_length=64, unique=True, null=True)
    version = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["year", "class_code"], name="unique_student_roster"
            ),
            models.CheckConstraint(
                condition=(models.Q(class_code__isnull=False, archived_code="", archived_at=None)
                           | (models.Q(class_code__isnull=True) & ~models.Q(archived_code=""))),
                name="roster_active_or_archived",
            )
        ]


class Student(models.Model):
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="students"
    )
    student_code = models.CharField(max_length=64)
    display_name = models.CharField(max_length=150)
    gender = models.CharField(max_length=8, blank=True, db_default="")
    birth_date = models.DateField(null=True, blank=True)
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


class Assessment(models.Model):
    share_id = models.UUIDField(null=True, unique=True, editable=False)
    start_at = models.DateTimeField(null=True, blank=True)
    duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    STATUS = [("draft", "Draft"), ("published", "Published"), ("closed", "Closed")]
    roster = models.ForeignKey(StudentRoster, on_delete=models.CASCADE)
    title = models.CharField(max_length=200)
    instructions = models.TextField(max_length=10000, blank=True)
    status = models.CharField(max_length=16, choices=STATUS, default="draft")
    created = models.DateTimeField(auto_now_add=True)
    published = models.DateTimeField(null=True, blank=True)
    closed = models.DateTimeField(null=True, blank=True)
    show_score = models.BooleanField(default=False)
    show_answers = models.BooleanField(default=False)
    score_on_grade = models.BooleanField(default=False)
    answers_on_grade = models.BooleanField(default=False, db_default=False)
    show_explanations = models.BooleanField(default=True)
    show_feedback = models.BooleanField(default=False)
    require_fullscreen = models.BooleanField(default=False)
    block_tab_switch = models.BooleanField(default=False)
    max_violations = models.PositiveSmallIntegerField(default=3)


class AssessmentQuestion(models.Model):
    TYPES = [
        ("single_choice", "Single choice"),
        ("multiple_choice", "Multiple choice"),
        ("short_text", "Short text"),
    ]
    assessment = models.ForeignKey(
        Assessment, on_delete=models.CASCADE, related_name="questions"
    )
    position = models.PositiveSmallIntegerField()
    prompt = models.TextField(max_length=10000)
    kind = models.CharField(max_length=20, choices=TYPES)
    points = models.PositiveSmallIntegerField(default=1)
    explanation = models.TextField(max_length=5000, blank=True)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["assessment", "position"],
                name="unique_assessment_question_position",
            )
        ]


class AssessmentOption(models.Model):
    question = models.ForeignKey(
        AssessmentQuestion, on_delete=models.CASCADE, related_name="options"
    )
    position = models.PositiveSmallIntegerField()
    text = models.CharField(max_length=2000)
    correct = models.BooleanField(default=False)

    class Meta:
        ordering = ["position"]


class AssessmentAttempt(models.Model):
    violations = models.PositiveSmallIntegerField(default=0)
    assessment = models.ForeignKey(
        Assessment, on_delete=models.CASCADE, related_name="attempts"
    )
    student = models.ForeignKey(Student, on_delete=models.CASCADE)
    status = models.CharField(max_length=16, default="in_progress")
    attempt_no = models.PositiveSmallIntegerField(default=1)
    score = models.PositiveSmallIntegerField(default=0)
    max_score = models.PositiveSmallIntegerField(default=0)
    started = models.DateTimeField(auto_now_add=True)
    submitted = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["assessment", "student", "attempt_no"], name="unique_assessment_attempt"
            ),
            models.UniqueConstraint(fields=["assessment", "student"], condition=models.Q(status="in_progress"), name="one_active_assessment_attempt"),
        ]


class RetakeGrant(models.Model):
    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE, related_name="retake_grants")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="retake_grants")
    request_id = models.UUIDField()
    created = models.DateTimeField(auto_now_add=True)
    expires = models.DateTimeField(null=True, blank=True)
    reason = models.CharField(max_length=500, blank=True)
    share_reason = models.BooleanField(default=False)
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["assessment", "request_id"], name="unique_retake_request")]


class AssessmentAnswer(models.Model):
    attempt = models.ForeignKey(
        AssessmentAttempt, on_delete=models.CASCADE, related_name="answers"
    )
    question = models.ForeignKey(AssessmentQuestion, on_delete=models.CASCADE)
    selected = models.JSONField(default=list)
    response = models.TextField(max_length=10000, blank=True)
    awarded = models.PositiveSmallIntegerField(default=0)
    review = models.CharField(max_length=16, default="auto")
    comment = models.TextField(max_length=1000, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "question"], name="unique_assessment_answer"
            )
        ]


class BonusPreset(models.Model):
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=60)
    rules = models.JSONField()

    class Meta:
        unique_together = ("teacher", "name")


class PracticeSet(models.Model):
    bonus_rules = models.JSONField(null=True, blank=True)
    bonus_enabled = models.BooleanField(default=False, db_default=False)
    STATUS = [("draft", "Draft"), ("published", "Published"), ("closed", "Closed")]
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="practice_sets"
    )
    title = models.CharField(max_length=200)
    instructions = models.TextField(max_length=10000, blank=True)
    status = models.CharField(max_length=16, choices=STATUS, default="draft")
    due_at = models.DateTimeField(null=True, blank=True)
    created = models.DateTimeField(auto_now_add=True)


class PracticeQuestion(models.Model):
    practice = models.ForeignKey(
        PracticeSet, on_delete=models.CASCADE, related_name="questions"
    )
    position = models.PositiveSmallIntegerField()
    prompt = models.TextField(max_length=10000)
    kind = models.CharField(max_length=20, choices=AssessmentQuestion.TYPES)
    points = models.PositiveSmallIntegerField(default=1)
    explanation = models.TextField(max_length=5000, blank=True)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["practice", "position"],
                name="unique_practice_question_position",
            )
        ]


class PracticeOption(models.Model):
    question = models.ForeignKey(
        PracticeQuestion, on_delete=models.CASCADE, related_name="options"
    )
    position = models.PositiveSmallIntegerField()
    text = models.CharField(max_length=2000)
    correct = models.BooleanField(default=False)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["question", "position"], name="unique_practice_option_position"
            )
        ]


class PracticeAttempt(models.Model):
    practice = models.ForeignKey(
        PracticeSet, on_delete=models.CASCADE, related_name="attempts"
    )
    student = models.ForeignKey(Student, on_delete=models.CASCADE)
    score = models.PositiveSmallIntegerField(default=0)
    max_score = models.PositiveSmallIntegerField(default=0)
    started = models.DateTimeField(auto_now_add=True)
    submitted = models.DateTimeField(null=True, blank=True)
    request_id = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["practice", "student", "request_id"],
                condition=~models.Q(request_id=""),
                name="unique_practice_submission",
            )
        ]


class PracticeAnswer(models.Model):
    attempt = models.ForeignKey(
        PracticeAttempt, on_delete=models.CASCADE, related_name="answers"
    )
    question = models.ForeignKey(PracticeQuestion, on_delete=models.CASCADE)
    selected = models.JSONField(default=list)
    response = models.TextField(max_length=10000, blank=True)
    awarded = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "question"], name="unique_practice_answer"
            )
        ]


class Homeroom(models.Model):
    roster = models.OneToOneField(
        StudentRoster, on_delete=models.CASCADE, related_name="homeroom"
    )
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    enabled = models.BooleanField(default=True)
    profile = models.JSONField(default=dict)


class HomeroomAttendance(models.Model):
    STATUS = [
        ("present", "Present"),
        ("absent", "Absent"),
        ("late", "Late"),
        ("excused", "Excused"),
    ]
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="homeroom_attendance"
    )
    student = models.ForeignKey(
        Student, on_delete=models.CASCADE, related_name="homeroom_attendance"
    )
    date = models.DateField()
    status = models.CharField(max_length=16, choices=STATUS, blank=True)
    note = models.CharField(max_length=1000, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["roster", "student", "date"], name="unique_homeroom_attendance"
            )
        ]


class HomeroomStudent(models.Model):
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="homeroom_students"
    )
    student = models.OneToOneField(
        Student, on_delete=models.CASCADE, related_name="homeroom_record"
    )
    role = models.CharField(max_length=64, blank=True)
    group = models.CharField(max_length=64, blank=True)
    seat = models.CharField(max_length=64, blank=True)
    note = models.TextField(max_length=1000, blank=True)


class AttendanceChange(models.Model):
    mark = models.ForeignKey(
        HomeroomAttendance, on_delete=models.CASCADE, related_name="changes"
    )
    changed = models.DateTimeField(auto_now_add=True)
    previous_status = models.CharField(max_length=16, blank=True)
    previous_note = models.CharField(max_length=1000, blank=True)


class ClassAnnouncement(models.Model):
    roster = models.ForeignKey(
        StudentRoster, on_delete=models.CASCADE, related_name="announcements"
    )
    title = models.CharField(max_length=200)
    body = models.TextField(max_length=5000)
    request_id = models.CharField(max_length=64, blank=True, default="")
    published_at = models.DateTimeField(auto_now_add=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["roster", "request_id"],
                condition=~models.Q(request_id=""),
                name="unique_announcement_request",
            )
        ]


class PaperAnswerKey(models.Model):
    assessment = models.OneToOneField(Assessment, on_delete=models.CASCADE, related_name="paper_key")
    answers = models.JSONField(default=list)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)


class PaperResult(models.Model):
    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE, related_name="paper_results")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="paper_results")
    score = models.PositiveSmallIntegerField(default=0)
    max_score = models.PositiveSmallIntegerField(default=0)
    answers = models.JSONField(default=list)
    comment = models.TextField(max_length=1000, blank=True)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["assessment", "student"], name="unique_paper_result")]


class QuestionDraft(models.Model):
    share_id = models.UUIDField(null=True, unique=True, editable=False)
    """Private authoring content, independent of a class or school year."""
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    mode = models.CharField(max_length=12, choices=[("practice", "Practice"), ("assessment", "Assessment")])
    title = models.CharField(max_length=200)
    instructions = models.TextField(blank=True)
    start_at = models.DateTimeField(null=True, blank=True)
    duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    target_class = models.CharField(max_length=64, blank=True, default="")
    show_score = models.BooleanField(default=False)
    show_answers = models.BooleanField(default=False)
    score_on_grade = models.BooleanField(default=False)
    answers_on_grade = models.BooleanField(default=False, db_default=False)
    show_explanations = models.BooleanField(default=True)
    show_feedback = models.BooleanField(default=False)
    require_fullscreen = models.BooleanField(default=False)
    block_tab_switch = models.BooleanField(default=False)
    max_violations = models.PositiveSmallIntegerField(default=3)
    questions = models.JSONField(default=list)
    updated = models.DateTimeField(auto_now=True)

    def payload(self):
        return dict(id=self.pk, shareId=self.share_id, mode=self.mode, title=self.title, instructions=self.instructions,
                    questions=self.questions, classCode="", status="draft",
                    startAt=self.start_at.isoformat() if self.start_at else None,
                    dueAt=self.due_at.isoformat() if self.due_at else None,
                    durationMinutes=self.duration_minutes, targetClass=self.target_class,
                    showScore=self.show_score, showAnswers=self.show_answers,
                    scoreOnGrade=self.score_on_grade, answersOnGrade=self.answers_on_grade,
                    showExplanations=self.show_explanations,
                    showFeedback=self.show_feedback,
                    requireFullscreen=self.require_fullscreen, blockTabSwitch=self.block_tab_switch,
                    maxViolations=self.max_violations, submitted=0, attempts=0, total=0, submissions=0)


class ChatArchive(models.Model):
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE)
    title = models.CharField(max_length=100)
    turns = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created", "-pk"]


class ScheduleActivity(models.Model):
    """A single date or weekly series, independent of curriculum sequencing."""
    KINDS = [("training", "Tập huấn"), ("club", "Ngoại khóa"), ("work", "Lao động"),
             ("arts", "Văn nghệ, thể thao"), ("meeting", "Họp chuyên môn"), ("other", "Khác")]
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE, related_name="activities")
    rosters = models.ManyToManyField(StudentRoster, blank=True)
    title = models.CharField(max_length=150)
    kind = models.CharField(max_length=12, choices=KINDS)
    starts = models.DateField()
    until = models.DateField()
    session = models.PositiveSmallIntegerField()
    first = models.PositiveSmallIntegerField()
    last = models.PositiveSmallIntegerField()
    place = models.CharField(max_length=120, blank=True)
    notes = models.CharField(max_length=500, blank=True)
    revision = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(models.Q(starts__lte=models.F("until"), session__in=[0, 1],
                                    first__gte=1, first__lte=models.F("last"), last__lte=5)),
                name="valid_activity_periods",
            )
        ]


class Redemption(models.Model):
    invitation = models.ForeignKey(Invitation, on_delete=models.PROTECT)
    teacher = models.OneToOneField(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    accepted = models.DateTimeField(null=True)
    version = models.CharField(max_length=32, blank=True)


class AdminActivation(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField()


class TeacherRecovery(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    nonce = models.CharField(max_length=64)
    last_step = models.BigIntegerField()
    failures = models.PositiveIntegerField(default=0)
    blocked_until = models.DateTimeField(null=True)


class OperatorKey(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    nonce = models.CharField(max_length=64)
    last_step = models.BigIntegerField(default=0)
    failures = models.PositiveIntegerField(default=0)
    blocked_until = models.DateTimeField(null=True)


class AccountEvent(models.Model):
    actor = models.PositiveBigIntegerField()
    action = models.CharField(max_length=64)
    target = models.CharField(max_length=64, blank=True)
    created = models.DateTimeField(auto_now_add=True)


class TeacherRecord(models.Model):
    school_group = models.ForeignKey("SchoolGroup", null=True, on_delete=models.PROTECT)
    teacher = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    group = models.CharField(max_length=150, blank=True)
    tags = models.JSONField(default=list)
    reset_digest = models.CharField(max_length=64, blank=True)
    reset_until = models.DateTimeField(null=True)


class SupportEntry(models.Model):
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    kind = models.CharField(max_length=16)
    message = models.TextField()
    created = models.DateTimeField(auto_now_add=True)
    author = models.PositiveBigIntegerField()
    reply = models.TextField(blank=True)
    replied_at = models.DateTimeField(null=True)
    replied_by = models.PositiveBigIntegerField(null=True)


class SchoolGroup(models.Model):
    name = models.CharField(max_length=150)
    normalized = models.CharField(max_length=450, unique=True)


class Notice(models.Model):
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    title = models.CharField(max_length=150, blank=True)
    body = models.TextField(blank=True)
    selection = models.JSONField(default=list)
    version = models.PositiveIntegerField(default=1)
    updated = models.DateTimeField(auto_now=True)
    sent = models.DateTimeField(null=True)
    recalled = models.DateTimeField(null=True)
    recipient_count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["author"], condition=models.Q(sent__isnull=True), name="one_notice_draft_per_operator")]


class NoticeDelivery(models.Model):
    notice = models.ForeignKey(Notice, on_delete=models.CASCADE, related_name="deliveries")
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    read_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["notice", "teacher"], name="one_notice_per_teacher")]


class OralEntry(models.Model):
    """One call per pupil per round. A pending draw survives a browser refresh."""
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="oral_entries")
    day = models.DateField()
    round_no = models.PositiveIntegerField(default=1)
    result = models.CharField(max_length=12, default="pending", choices=[
        ("pending", "Đang gọi"), ("ready", "Thuộc bài"), ("unready", "Chưa thuộc"),
        ("skip", "Bỏ qua"), ("absent", "Vắng"),
    ])
    note = models.CharField(max_length=250, blank=True)
    score = models.DecimalField(max_digits=3, decimal_places=1, null=True)
    revision = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["student", "day", "round_no"], name="one_oral_call_per_round"),
            models.CheckConstraint(condition=models.Q(score__range=(0, 10)), name="oral_score_range"),
        ]


class Supplement(models.Model):
    year = models.ForeignKey(AcademicYear, on_delete=models.CASCADE, related_name="supplements")
    name = models.CharField(max_length=100)
    revision = models.PositiveIntegerField(default=1)

    class Meta:
        unique_together = ("year", "name")


class SupplementLesson(models.Model):
    subject = models.ForeignKey(Supplement, on_delete=models.CASCADE, related_name="lessons")
    week = models.PositiveSmallIntegerField()
    grade = models.PositiveSmallIntegerField()
    sequence = models.PositiveSmallIntegerField(default=1)
    theme = models.TextField()
    dates = models.CharField(max_length=80)
    title = models.TextField()
    kind = models.TextField()
    body = models.TextField()

    class Meta:
        unique_together = ("subject", "week", "grade", "sequence")


class SupplementPeriod(models.Model):
    """Week of delivery can differ from the lesson's curriculum week."""
    lesson = models.ForeignKey(SupplementLesson, on_delete=models.CASCADE, related_name="periods")
    roster = models.ForeignKey(StudentRoster, on_delete=models.CASCADE)
    week = models.PositiveSmallIntegerField(db_index=True)
    day = models.PositiveSmallIntegerField()
    session = models.PositiveSmallIntegerField()
    period = models.PositiveSmallIntegerField()

    class Meta:
        unique_together = ("lesson", "roster")
