# LaunchOS Backend

Production-ready FastAPI backend for LaunchOS Sales OS with:
- MongoDB Atlas (Motor async driver)
- Layered architecture (Repository + Service + Event)
- Event-driven email job orchestration
- Queue integration abstraction (SQS placeholder)
- JWT auth with role-based authorization
- Multi-tenant isolation via `organization_id`
- AWS SAM parent + nested child stacks

## Architecture

Flow:
`Route -> Service -> Repository -> MongoDB`

Events:
`Service -> Event Handler -> Notification/Email -> EmailJob -> Queue`

All records are organization-scoped:
- Every document includes `organization_id`
- Every query filters by `organization_id`

## Local Setup

```bash
cd backend
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

API docs:
- `http://localhost:8000/docs`

Health check:
- `GET /health`

## API Versioning

Base prefix:
- `/api/v1`

Route modules:
- `/ai`
- `/users`
- `/customers`
- `/companies`
- `/deals`
- `/tasks`
- `/support`
- `/emails`

AI email generation endpoint:
- `POST /api/v1/ai/generate-email`

Required AI env variables:
- `GEMINI_API_KEY`

Optional AI env variables:
- `GEMINI_MODEL` (default: `gemini-2.5-flash`)
- `GEMINI_TIMEOUT_SECONDS` (default: `30`)

## Security

- JWT Bearer auth (`/api/v1/users/login`)
- Password hashing with bcrypt
- Role-based access control:
  - `admin`
  - `sales`
  - `viewer`

## Email System

`EmailService` supports:
- `send_system_email()`
- `send_user_email()`

Provider abstraction:
- `EmailProviderInterface`
- `SESProvider` (placeholder)
- `GmailProvider` (future OAuth integration)

Email jobs are stored in `email_jobs` collection and then queued using `QueueService`.

## Scheduler

`app/lambdas/scheduler_handler.py` runs periodic overdue-task scans and creates system email jobs.

## AWS SAM Deployment

Parent template:
- `sam/template.yaml`

Nested stacks:
- `sam/stacks/api-stack.yaml`
- `sam/stacks/queue-stack.yaml`
- `sam/stacks/email-stack.yaml`
- `sam/stacks/scheduler-stack.yaml`

Build + deploy:

```bash
cd backend/sam
sam build -t template.yaml
sam deploy --guided
```
