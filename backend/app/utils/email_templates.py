from __future__ import annotations

from app.core.config import get_settings


def _default_from_address() -> str:
    return str(get_settings().SES_FROM_ADDRESS or "notifications@klyrocrm.app")


def deal_won_template(
    *,
    recipient_emails: list[str],
    deal_name: str,
    deal_value: float,
    from_address: str | None = None,
) -> dict:
    html_body = f"""
    <h2>🎉 Deal Won: {deal_name}</h2>
    <p>Congratulations! A deal has been marked as <strong>Closed Won</strong>.</p>
    <ul>
      <li><strong>Deal:</strong> {deal_name}</li>
      <li><strong>Value:</strong> ${deal_value:,.2f}</li>
    </ul>
    <p>Log in to KlyroCRM to view the full deal details.</p>
    """
    return {
        "to": recipient_emails,
        "subject": f"Deal won: {deal_name}",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }


def overdue_task_template(
    *,
    recipient_emails: list[str],
    overdue_count: int,
    from_address: str | None = None,
) -> dict:
    html_body = f"""
    <h2>⚠️ Overdue Task Alert</h2>
    <p>You have <strong>{overdue_count}</strong> overdue task(s) in KlyroCRM.</p>
    <p>Please log in to review and action them before they fall further behind.</p>
    """
    return {
        "to": recipient_emails,
        "subject": f"Overdue task alert — {overdue_count} task(s) need attention",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }


def customer_email_template(*, subject: str, html_body: str, to: str | list[str]) -> dict:
    """Generic customer-facing email payload (sent via OAuth provider)."""
    to_list = [to] if isinstance(to, str) else to
    return {
        "to": to_list,
        "subject": subject,
        "html_body": html_body,
    }


def password_reset_template(
    *,
    recipient_email: str,
    reset_url: str,
    expires_minutes: int = 30,
    from_address: str | None = None,
) -> dict:
    html_body = f"""
    <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
      <h2 style=\"margin: 0 0 12px;\">Reset your KlyroCRM password</h2>
      <p>We received a request to reset your password.</p>
      <p>
        Click this link to set a new password:
        <a href=\"{reset_url}\">Reset password</a>
      </p>
      <p>This link expires in {expires_minutes} minutes.</p>
      <p>If you did not request this, you can safely ignore this email.</p>
    </div>
    """
    return {
        "to": [recipient_email],
        "subject": "Reset your KlyroCRM password",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }


def due_soon_tasks_template(
    *,
    recipient_email: str,
    tasks: list[dict],
    days_ahead: int,
    from_address: str | None = None,
) -> dict:
    rows = "".join(
        f"<li><strong>{str(task.get('title') or 'Untitled task')}</strong> - due {str(task.get('due_date') or '')}</li>"
        for task in tasks[:12]
    )
    html_body = f"""
    <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
      <h2 style=\"margin: 0 0 12px;\">Upcoming task reminders</h2>
      <p>You have <strong>{len(tasks)}</strong> task(s) due within the next {days_ahead} day(s).</p>
      <ul>{rows}</ul>
      <p>Log in to KlyroCRM to keep your pipeline on track.</p>
    </div>
    """
    return {
        "to": [recipient_email],
        "subject": f"Upcoming task reminder - {len(tasks)} task(s) due soon",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }


def task_assignment_template(
        *,
        recipient_email: str,
        assignee_name: str | None,
        task_title: str,
        due_date: str,
        priority: str,
        task_type: str,
        assigned_by_name: str,
        app_url: str,
        from_address: str | None = None,
) -> dict:
        greeting_name = (assignee_name or "there").strip() or "there"
        html_body = f"""
        <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
            <h2 style=\"margin: 0 0 12px;\">New task assigned</h2>
            <p>Hi {greeting_name},</p>
            <p><strong>{assigned_by_name}</strong> assigned a task to you in KlyroCRM.</p>
            <ul>
                <li><strong>Task:</strong> {task_title}</li>
                <li><strong>Due date:</strong> {due_date}</li>
                <li><strong>Priority:</strong> {priority}</li>
                <li><strong>Type:</strong> {task_type}</li>
            </ul>
            <p>Open your tasks: <a href=\"{app_url}\">{app_url}</a></p>
        </div>
        """
        return {
                "to": [recipient_email],
                "subject": f"Task assigned: {task_title}",
                "html_body": html_body,
                "from_address": from_address or _default_from_address(),
        }


def team_invitation_template(
        *,
        invitee_email: str,
        invitee_name: str | None,
        inviter_name: str,
        inviter_email: str,
        role: str,
        join_url: str,
        organization_name: str | None = None,
        temporary_password: str | None = None,
) -> dict:
        role_label = role.replace("_", " ").title()
        greeting_name = (invitee_name or "there").strip() or "there"
        org_line = f" to join {organization_name}" if organization_name else ""

        html_body = f"""
        <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
            <h2 style=\"margin: 0 0 12px;\">Join KlyroCRM</h2>
            <p>Hi {greeting_name},</p>
            <p>
                <strong>{inviter_name}</strong> ({inviter_email}) invited you{org_line}.
            </p>
            <p>Your role will be <strong>{role_label}</strong>.</p>
            {f'<p><strong>Temporary password:</strong> {temporary_password}</p>' if temporary_password else ''}
            <p>
                Sign in to accept the invitation:
                <a href=\"{join_url}\">{join_url}</a>
            </p>
            <p style=\"margin-top: 16px;\">Welcome to KlyroCRM.</p>
        </div>
        """

        return {
                "to": [invitee_email],
                "subject": "KlyroCRM team invitation",
                "html_body": html_body,
        }


def lead_assignment_template(
    *,
    recipient_email: str,
    assignee_name: str | None,
    lead_name: str,
    assigned_by_name: str,
    app_url: str,
    from_address: str | None = None,
) -> dict:
    greeting_name = (assignee_name or "there").strip() or "there"
    html_body = f"""
    <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
      <h2 style=\"margin: 0 0 12px;\">New lead assigned</h2>
      <p>Hi {greeting_name},</p>
      <p><strong>{assigned_by_name}</strong> assigned lead <strong>{lead_name}</strong> to you.</p>
      <p>Open your leads: <a href=\"{app_url}\">{app_url}</a></p>
    </div>
    """
    return {
        "to": [recipient_email],
        "subject": f"Lead assigned: {lead_name}",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }


def deal_stage_changed_template(
    *,
    recipient_email: str,
    recipient_name: str | None,
    deal_name: str,
    previous_stage: str,
    current_stage: str,
    changed_by_name: str,
    app_url: str,
    from_address: str | None = None,
) -> dict:
    greeting_name = (recipient_name or "there").strip() or "there"
    html_body = f"""
    <div style=\"font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f172a;\">
      <h2 style=\"margin: 0 0 12px;\">Deal stage updated</h2>
      <p>Hi {greeting_name},</p>
      <p><strong>{changed_by_name}</strong> moved deal <strong>{deal_name}</strong>.</p>
      <ul>
        <li><strong>From:</strong> {previous_stage}</li>
        <li><strong>To:</strong> {current_stage}</li>
      </ul>
      <p>View deal updates: <a href=\"{app_url}\">{app_url}</a></p>
    </div>
    """
    return {
        "to": [recipient_email],
        "subject": f"Deal update: {deal_name} -> {current_stage}",
        "html_body": html_body,
        "from_address": from_address or _default_from_address(),
    }
