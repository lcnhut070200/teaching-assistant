from plans import results, dashboard, exam_export
from plans.practice_work import practice_attempt
from django.urls import path
from plans import reminders, activity, paper, views, classroom, assessments, assessment_reports, practice, practice_stats, question_import, homeroom, announcements
from plans.accounts import session
from plans.class_access import shared_link
from plans.class_management import manage_class

urlpatterns = [
    path("api/years/<int:start>/classes/", manage_class),
    path("api/years/<int:start>/dashboard/", dashboard.overview),
    path("api/years/<int:start>/results/", results.results),
    path("api/years/<int:start>/assessments/<int:assessment_id>/original/", exam_export.original),
    path("api/years/<int:start>/assessments/template/", results.template),
    path("api/session/", session),
    path("api/years/<int:start>/", views.settings),
    path("api/years/<int:start>/weeks/<int:week>/", views.weekly),
    path("api/years/<int:start>/materials/", views.materials),
    path("api/years/<int:start>/students/", classroom.students),
    path("api/years/<int:start>/reminder/", reminders.reminder),
    path("api/years/<int:start>/assignments/", classroom.assignments),
    path("api/years/<int:start>/assessments/", assessments.assessments),
    path("api/years/<int:start>/assessments/<int:assessment_id>/report/", assessment_reports.report),
    path("api/years/<int:start>/assessments/import/", question_import.preview),
    path("api/years/<int:start>/practice/", practice.practice),
    path("api/years/<int:start>/practice/<int:practice_id>/stats/", practice_stats.practice_stats),
    path("api/years/<int:start>/homeroom/", homeroom.homeroom),
    path("api/years/<int:start>/activity/", activity.activity),
    path("api/years/<int:start>/paper/", paper.paper),
    path("api/years/<int:start>/announcements/", announcements.announcements),
    path("api/practice-attempts/", practice_attempt),
    path("api/shared-exam/", assessments.shared_exam),
    path("api/attempts/", assessments.attempts),
    path("api/work/", classroom.work),
    path("api/years/<int:start>/weeks/<int:week>/overview/", views.overview),
    path("api/years/<int:start>/weeks/<int:week>/archive/", views.archive),
    path("api/years/<int:start>/weeks/<int:week>/exports/", views.exports),
    path("api/years/<int:start>/weeks/<int:week>/submission/", views.submission),
    path("api/years/<int:start>/submissions/", views.submissions),
    path("api/exports/<int:pk>/", views.download),
    path("api/years/<int:start>/class-access/", shared_link),
]
