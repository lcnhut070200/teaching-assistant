from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("plans", "0028_student_results")]
    operations = [
        migrations.CreateModel(
            name="CalendarEvent",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "kind",
                    models.CharField(
                        choices=[
                            ("exam", "Lịch thi"),
                            ("holiday", "Ngày nghỉ"),
                            ("meeting", "Cuộc họp"),
                            ("other", "Sự kiện khác"),
                        ],
                        default="other",
                        max_length=16,
                    ),
                ),
                ("title", models.CharField(max_length=200)),
                ("starts", models.DateField()),
                ("ends", models.DateField(blank=True, null=True)),
                ("class_code", models.CharField(blank=True, max_length=32)),
                ("notes", models.TextField(blank=True, max_length=2000)),
                ("confirmed", models.BooleanField(default=True)),
                ("created", models.DateTimeField(auto_now_add=True)),
                (
                    "year",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="calendar_events",
                        to="plans.academicyear",
                    ),
                ),
            ],
            options={
                "ordering": ["starts", "pk"],
                "indexes": [
                    models.Index(
                        fields=["year", "starts"], name="plans_calend_year_6f7b1a_idx"
                    )
                ],
            },
        ),
    ]
