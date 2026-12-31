"""Teacher dashboard totals and recent titles, without question or pupil data."""
from django.db.models import Count, F, Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from .models import Assessment, AssessmentAttempt, PracticeSet, QuestionDraft
from .views import private


@private
@require_GET
def overview(request, year, start):
    codes = list(year.targets) if year else []
    scope = dict(roster__year=year, roster__class_code__in=codes)
    exams = Assessment.objects.filter(**scope)
    practice = PracticeSet.objects.filter(**scope, status__in=["published", "closed"])
    now = timezone.now()
    active = Q(status="published") & (Q(due_at=None) | Q(due_at__gt=now))
    drafts = QuestionDraft.objects.filter(teacher=request.user)

    def library(items, mode):
        private_items = drafts.filter(mode=mode)
        totals = items.aggregate(total=Count("id"), opened=Count("id", filter=active),
                                 drafts=Count("id", filter=Q(status="draft")))
        count = private_items.count()
        totals["total"] += count
        totals["drafts"] += count
        recent = [(updated, dict(id=pk, title=title, classCode="", status="draft"))
                  for updated, pk, title in private_items.order_by("-updated", "-pk")
                  .values_list("updated", "pk", "title")[:3]]
        for item in items.select_related("roster").order_by("-created", "-pk")[:3]:
            status = item.status
            if status == "published" and item.due_at and item.due_at <= now:
                status = "expired"
            recent.append((item.created, dict(id=item.pk, title=item.title,
                           classCode=item.roster.class_code, status=status)))
        recent.sort(key=lambda pair: pair[0], reverse=True)
        return dict(**totals, recent=[row for _, row in recent[:3]])

    attempts = AssessmentAttempt.objects.filter(
        assessment__in=exams.exclude(status="draft"), student__active=True,
        student__roster_id=F("assessment__roster_id"), submitted__isnull=False,
    )
    reviews = attempts.aggregate(total=Count("id"), pending=Count("id", filter=Q(status="needs_review")))
    per_class = {}
    for row in exams.filter(active).values("roster__class_code", "id").annotate(
        done=Count("attempts__student", distinct=True, filter=Q(
            attempts__submitted__isnull=False, attempts__student__active=True,
            attempts__student__roster_id=F("roster_id"))),
    ):
        info = per_class.setdefault(row["roster__class_code"], dict(opened=0, done=0))
        info["opened"] += 1
        info["done"] += row["done"]
    return JsonResponse(dict(exams=library(exams, "assessment"), practice=library(practice, "practice"),
                             reviews=reviews, classes=per_class))
