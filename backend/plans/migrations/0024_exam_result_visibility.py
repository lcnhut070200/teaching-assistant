from django.db import migrations, models
class Migration(migrations.Migration):
    dependencies = [('plans', '0023_exam_schedule')]
    operations = [
        migrations.AddField(model_name='assessment', name='show_score', field=models.BooleanField(default=False)),
        migrations.AddField(model_name='assessment', name='show_answers', field=models.BooleanField(default=False)),
        migrations.AddField(model_name='questiondraft', name='show_score', field=models.BooleanField(default=False)),
        migrations.AddField(model_name='questiondraft', name='show_answers', field=models.BooleanField(default=False)),
    ]
