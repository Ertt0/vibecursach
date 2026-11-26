# Tutor Booking

## Запуск backend

Нужны Python 3.11+ и запущенная PostgreSQL. Создайте пустую базу и пользователя с правами создавать таблицы в её схеме. Из корня репозитория в PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Copy-Item .env.example .env
```

Заполните в `.env` два параметра. Подставьте данные своей базы и случайный секрет для подписи JWT. Закодируйте специальные символы пароля в URL.

```dotenv
DATABASE_URL=postgresql+psycopg://tutor:password@127.0.0.1:5432/tutor_booking
SECRET_KEY=<случайный секрет>
```

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
Set-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m alembic current
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Документация API доступна по адресу `http://127.0.0.1:8000/docs`.

## Регистрация и вход

Из второго окна PowerShell отправьте JSON-запросы:

```powershell
$registration = @{
    first_name = 'Petr'
    last_name = 'Petrov'
    email = 'teacher@example.com'
    password = 'example-password'
    public_slug = 'petrov-auth-demo'
    timezone = 'Europe/Moscow'
} | ConvertTo-Json
Invoke-RestMethod http://127.0.0.1:8000/api/auth/register -Method Post -ContentType application/json -Body $registration

$credentials = @{email = 'teacher@example.com'; password = 'example-password'} | ConvertTo-Json
$login = Invoke-RestMethod http://127.0.0.1:8000/api/auth/login -Method Post -ContentType application/json -Body $credentials
Invoke-RestMethod http://127.0.0.1:8000/api/teacher/me -Headers @{Authorization = "Bearer $($login.access_token)"}
```

Регистрация возвращает `201` и профиль. Для повторного прогона задайте новые email и slug. Вход возвращает `200` и JWT на один час. `/api/teacher/me` возвращает профиль текущего преподавателя или `401` при отсутствии действительного токена.

## Публичный профиль и свободные слоты

На локальной тестовой PostgreSQL после `alembic upgrade head` выполните из `backend/`:

```powershell
$demoPaths = ..\.venv\Scripts\python.exe -m app.seed_demo
Invoke-RestMethod ("http://127.0.0.1:8000" + $demoPaths[0])
Invoke-RestMethod ("http://127.0.0.1:8000" + $demoPaths[1])
```

Команда добавляет публичный профиль `petrov` и открытый слот на 10:00 через три календарных дня по Москве. Повторный запуск в тот же день использует тот же слот. Команда печатает путь к профилю и путь к списку с нужной датой. Запросы к запущенному API выполняются без JWT.

Публичный профиль возвращает `first_name`, `last_name`, `public_slug` и `timezone`. Список возвращает массив объектов с числовым `id`, `starts_at` и `ends_at` в ISO 8601 с часовым поясом. Оба параметра `date_from` и `date_to` обязательны и принимают даты `YYYY-MM-DD`. Начало слота должно попадать в этот период по часовому поясу преподавателя, включая обе даты. В выдачу входят открытые слоты с началом через 24 часа или позже. Для пустого периода API возвращает `[]`, для неизвестного преподавателя — `404`, для некорректных дат — `422`.

## Тесты

Для интеграционных тестов из `backend/` укажите в переменной `DATABASE_URL` URL отдельной тестовой PostgreSQL, задайте `SECRET_KEY`, примените миграцию и запустите:

```powershell
..\.venv\Scripts\python.exe -m pytest
```
