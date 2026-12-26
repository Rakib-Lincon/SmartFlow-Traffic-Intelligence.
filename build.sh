
#!/usr/bin/env bash

set -o errexit

echo "Installing dependencies..."
pip install -r requirements.txt
echo "Collecting static files..."
python manage.py collectstatic --noinput
echo "Running database migrations..."
python manage.py migrate --noinput

echo "Creating Django superuser..."

python manage.py shell <<'PY'
import os
from django.contrib.auth import get_user_model

User = get_user_model()

username = os.environ.get("DJANGO_SUPERUSER_USERNAME")
email = os.environ.get("DJANGO_SUPERUSER_EMAIL")
password = os.environ.get("DJANGO_SUPERUSER_PASSWORD")

if not all([username, email, password]):
    raise RuntimeError("Superuser environment variables are missing.")

user, created = User.objects.get_or_create(
    username=username,
    defaults={
        "email": email,
        "is_staff": True,
        "is_superuser": True,
        "is_active": True,
    },
)

if created:
    user.set_password(password)
    user.save()
    print("Superuser created successfully!")
else:
    print("Superuser already exists. No changes made.")
PY

echo "Build completed successfully!"
