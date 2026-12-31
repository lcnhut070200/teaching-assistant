from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("plans", "0024_exam_result_visibility")]

    operations = [
        migrations.AddField(
            model_name="assessment",
            name="require_fullscreen",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="assessment",
            name="block_tab_switch",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="assessment",
            name="max_violations",
            field=models.PositiveSmallIntegerField(default=3),
        ),
    ]
