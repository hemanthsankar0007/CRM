"""AutomationService — multi-step email sequence orchestration."""
from __future__ import annotations

import re
from datetime import datetime, timedelta

from app.core.constants import (
    AutomationEnrollmentStatus,
    AutomationJobStatus,
    AutomationStatus,
    AutomationTrigger,
    ConditionField,
    ConditionOperator,
    DelayUnit,
    UserRole,
)
from app.repositories.automation_repo import (
    AutomationEnrollmentRepository,
    AutomationJobRepository,
    AutomationRuleRepository,
)
from app.repositories.customer_repo import CustomerRepository
from app.repositories.deal_repo import DealRepository
from app.repositories.oauth_token_repo import OAuthTokenRepository
from app.schemas.automation_schema import AutomationRuleCreate, AutomationRuleUpdate
from app.services.activity_service import ActivityService
from app.services.email_service import GmailProvider
from app.utils.helpers import apply_audit_fields, utc_now


# ─── Template helpers ─────────────────────────────────────────────────────────

_TEMPLATE_VAR_PATTERN = re.compile(r"\{\{\s*([A-Za-z_]\w*)\s*\}\}")

def _render_template(text: str, variables: dict[str, str]) -> str:
    if not text:
        return ""
    if not variables:
        return text

    normalized = {
        str(key).strip(): "" if value is None else str(value)
        for key, value in variables.items()
    }

    def _replace(match: re.Match[str]) -> str:
        key = match.group(1)
        return normalized.get(key, match.group(0))

    return _TEMPLATE_VAR_PATTERN.sub(_replace, text)


def _build_variables(customer: dict, sender_name: str = "") -> dict[str, str]:
    first = customer.get("first_name") or ""
    last = customer.get("last_name") or ""
    return {
        "customer_name": f"{first} {last}".strip() or "there",
        "company_name": customer.get("company_name") or customer.get("company") or "",
        "sender_name": sender_name,
        "product_name": "",
        "deal_value": "",
    }


def _compute_delay(delay_value: int, delay_unit: str, from_time: datetime | None = None) -> datetime:
    base = from_time or utc_now()
    if delay_unit == DelayUnit.MINUTES:
        return base + timedelta(minutes=delay_value)
    if delay_unit == DelayUnit.HOURS:
        return base + timedelta(hours=delay_value)
    return base + timedelta(days=max(0, delay_value))


def _compare(actual: object, operator: str, expected: str) -> bool:
    try:
        if operator in (ConditionOperator.GT, ConditionOperator.LT):
            a, e = float(str(actual)), float(expected)
            return a > e if operator == ConditionOperator.GT else a < e
        if operator == ConditionOperator.EQ:
            return str(actual).lower() == expected.lower()
        if operator == ConditionOperator.NE:
            return str(actual).lower() != expected.lower()
        if operator == ConditionOperator.CONTAINS:
            return expected.lower() in str(actual).lower()
    except (ValueError, TypeError):
        pass
    return False


# ─── Service ─────────────────────────────────────────────────────────────────

class AutomationService:
    def __init__(
        self,
        rule_repo: AutomationRuleRepository,
        enrollment_repo: AutomationEnrollmentRepository,
        job_repo: AutomationJobRepository,
        customer_repo: CustomerRepository,
        oauth_token_repo: OAuthTokenRepository,
        activity_service: ActivityService,
        deal_repo: DealRepository | None = None,
    ) -> None:
        self.rule_repo = rule_repo
        self.enrollment_repo = enrollment_repo
        self.job_repo = job_repo
        self.customer_repo = customer_repo
        self.oauth_token_repo = oauth_token_repo
        self.activity_service = activity_service
        self.deal_repo = deal_repo

    # ── Internal helpers ──────────────────────────────────────────────────────

    def _serialize_payload(self, data: dict) -> dict:
        """Convert Pydantic sub-models to plain dicts for Mongo storage."""
        for key in ("steps", "conditions"):
            if key in data and isinstance(data[key], list):
                data[key] = [
                    s.model_dump() if hasattr(s, "model_dump") else dict(s)
                    for s in data[key]
                ]
        if "safety" in data and hasattr(data["safety"], "model_dump"):
            data["safety"] = data["safety"].model_dump()
        return data

    async def _get_stats(self, *, rule_id: str, organization_id: str) -> dict:
        jobs = await self.job_repo.list(organization_id=organization_id, filters={"rule_id": rule_id})
        enrollments = await self.enrollment_repo.list(organization_id=organization_id, filters={"rule_id": rule_id})
        return {
            "emails_sent": sum(1 for j in jobs if j.get("status") == AutomationJobStatus.SENT),
            "emails_failed": sum(1 for j in jobs if j.get("status") in (AutomationJobStatus.FAILED, AutomationJobStatus.CANCELLED)),
            "enrollments_active": sum(1 for e in enrollments if e.get("status") == AutomationEnrollmentStatus.ACTIVE),
            "enrollments_completed": sum(1 for e in enrollments if e.get("status") == AutomationEnrollmentStatus.COMPLETED),
            "enrollments_stopped": sum(1 for e in enrollments if e.get("status") == AutomationEnrollmentStatus.STOPPED),
        }

    # ── CRUD ──────────────────────────────────────────────────────────────────

    async def create_rule(
        self,
        *,
        organization_id: str,
        created_by: str,
        payload: AutomationRuleCreate,
    ) -> dict:
        data = self._serialize_payload(payload.model_dump())
        data["emails_sent"] = 0
        data["status"] = AutomationStatus.DRAFT
        rule = await self.rule_repo.create(
            apply_audit_fields(data, organization_id=organization_id, created_by=created_by)
        )
        rule["stats"] = {"emails_sent": 0, "emails_failed": 0, "enrollments_active": 0,
                         "enrollments_completed": 0, "enrollments_stopped": 0}
        return rule

    def _rule_visible(self, *, rule: dict, actor_id: str, role: UserRole) -> bool:
        if role == UserRole.ADMIN:
            return True
        return rule.get("created_by") == actor_id or rule.get("sender_user_id") == actor_id

    async def list_rules(self, *, organization_id: str, actor_id: str, role: UserRole) -> list[dict]:
        filters = None
        if role != UserRole.ADMIN:
            filters = {"$or": [{"created_by": actor_id}, {"sender_user_id": actor_id}]}
        rules = await self.rule_repo.list(organization_id=organization_id, filters=filters)
        for rule in rules:
            rule["stats"] = await self._get_stats(rule_id=rule["id"], organization_id=organization_id)
        return rules

    async def get_rule(self, *, rule_id: str, organization_id: str, actor_id: str, role: UserRole) -> dict:
        rule = await self.rule_repo.get_by_id(item_id=rule_id, organization_id=organization_id)
        if rule is None:
            raise ValueError(f"Automation rule {rule_id} not found")
        if not self._rule_visible(rule=rule, actor_id=actor_id, role=role):
            raise ValueError(f"Automation rule {rule_id} not found")
        rule["stats"] = await self._get_stats(rule_id=rule_id, organization_id=organization_id)
        return rule

    async def update_rule(
        self,
        *,
        rule_id: str,
        organization_id: str,
        actor_id: str,
        role: UserRole,
        payload: AutomationRuleUpdate,
    ) -> dict:
        await self.get_rule(
            rule_id=rule_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        data = self._serialize_payload(payload.model_dump(exclude_none=True))
        updated = await self.rule_repo.update_by_id(
            item_id=rule_id, organization_id=organization_id, payload=data
        )
        if updated is None:
            raise ValueError(f"Automation rule {rule_id} not found")
        updated["stats"] = await self._get_stats(rule_id=rule_id, organization_id=organization_id)
        return updated

    async def delete_rule(self, *, rule_id: str, organization_id: str, actor_id: str, role: UserRole) -> bool:
        await self.get_rule(
            rule_id=rule_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        return await self.rule_repo.delete_by_id(item_id=rule_id, organization_id=organization_id)

    async def activate_rule(self, *, rule_id: str, organization_id: str, actor_id: str, role: UserRole) -> dict:
        await self.get_rule(
            rule_id=rule_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        rule = await self.rule_repo.update_by_id(
            item_id=rule_id, organization_id=organization_id,
            payload={"status": AutomationStatus.ACTIVE},
        )
        if rule is None:
            raise ValueError(f"Automation rule {rule_id} not found")
        rule["stats"] = await self._get_stats(rule_id=rule_id, organization_id=organization_id)
        return rule

    async def pause_rule(self, *, rule_id: str, organization_id: str, actor_id: str, role: UserRole) -> dict:
        await self.get_rule(
            rule_id=rule_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        updated = await self.rule_repo.update_by_id(
            item_id=rule_id, organization_id=organization_id,
            payload={"status": AutomationStatus.PAUSED},
        )
        if updated is None:
            raise ValueError(f"Automation rule {rule_id} not found")
        updated["stats"] = await self._get_stats(rule_id=rule_id, organization_id=organization_id)
        return updated

    # ── Conditions ────────────────────────────────────────────────────────────

    async def _evaluate_conditions(
        self, *, rule: dict, customer_id: str, organization_id: str
    ) -> bool:
        conditions = rule.get("conditions") or []
        if not conditions:
            return True

        customer = await self.customer_repo.get_by_id(
            item_id=customer_id, organization_id=organization_id
        )
        if not customer:
            return False

        deals: list[dict] = []
        if self.deal_repo:
            deals = await self.deal_repo.list(
                organization_id=organization_id, filters={"customer_id": customer_id}
            )

        for cond in conditions:
            field = cond.get("field", "")
            operator = cond.get("operator", "eq")
            value = str(cond.get("value", ""))

            if field == ConditionField.DEAL_VALUE:
                max_val = max((float(d.get("value") or 0) for d in deals), default=0.0)
                if not _compare(max_val, operator, value):
                    return False

            elif field == ConditionField.DEAL_STAGE:
                stages = {str(d.get("stage", "")) for d in deals}
                if operator == ConditionOperator.EQ and value not in stages:
                    return False
                if operator == ConditionOperator.NE and value in stages:
                    return False

            elif field == ConditionField.CUSTOMER_STATUS:
                status_val = customer.get("journey_stage", "")
                if not _compare(status_val, operator, value):
                    return False

            elif field == ConditionField.CUSTOMER_JOURNEY_STAGE:
                status_val = customer.get("journey_stage", "")
                if not _compare(status_val, operator, value):
                    return False

            elif field == ConditionField.CUSTOMER_LEAD_STATE:
                lead_state = customer.get("lead_state", "")
                if not _compare(lead_state, operator, value):
                    return False

            elif field == ConditionField.COMPANY:
                company = customer.get("company_name") or customer.get("company") or ""
                if not _compare(company, operator, value):
                    return False

            elif field == ConditionField.DEAL_STATUS:
                deal_stages = {str(d.get("stage", "")).lower() for d in deals}
                closed_won = "closed_won" in deal_stages
                closed_lost = "closed_lost" in deal_stages
                expected = value.strip().lower().replace(" ", "_")
                current_status = (
                    "won" if closed_won else "lost" if closed_lost else "open"
                )
                if not _compare(current_status, operator, expected):
                    return False

        return True

    # ── Enrollment ────────────────────────────────────────────────────────────

    async def enroll_customers(
        self,
        *,
        rule_id: str,
        organization_id: str,
        created_by: str,
        actor_id: str,
        role: UserRole,
        customer_ids: list[str],
        start_step: int = 0,
    ) -> dict:
        rule = await self.get_rule(
            rule_id=rule_id,
            organization_id=organization_id,
            actor_id=actor_id,
            role=role,
        )
        steps = rule.get("steps") or []
        if not steps:
            raise ValueError("Rule has no steps configured")

        # Clamp start_step
        max_step = max(s["step_order"] for s in steps)
        start_step = max(0, min(start_step, max_step))
        step = next((s for s in steps if s["step_order"] == start_step), steps[0])

        enrolled = 0
        skipped_conditions = 0

        for cid in customer_ids:
            existing = await self.enrollment_repo.get_active_enrollment(
                rule_id=rule_id, customer_id=cid, organization_id=organization_id
            )
            if existing:
                continue

            if not await self._evaluate_conditions(
                rule=rule, customer_id=cid, organization_id=organization_id
            ):
                skipped_conditions += 1
                continue

            enrollment = await self.enrollment_repo.create(
                apply_audit_fields(
                    {
                        "rule_id": rule_id,
                        "customer_id": cid,
                        "next_step": start_step,
                        "status": AutomationEnrollmentStatus.ACTIVE,
                        "stopped_reason": None,
                    },
                    organization_id=organization_id,
                    created_by=created_by,
                )
            )

            await self._schedule_job(
                rule=rule, step=step, enrollment_id=enrollment["id"],
                customer_id=cid, organization_id=organization_id, created_by=created_by,
            )
            enrolled += 1

        return {"enrolled": enrolled, "skipped_conditions": skipped_conditions}

    # ── Job scheduling ────────────────────────────────────────────────────────

    async def _schedule_job(
        self,
        *,
        rule: dict,
        step: dict,
        enrollment_id: str,
        customer_id: str,
        organization_id: str,
        created_by: str,
        from_time: datetime | None = None,
    ) -> dict:
        delay_value = int(step.get("delay_value", 0))
        delay_unit = step.get("delay_unit", DelayUnit.DAYS)
        scheduled_time = _compute_delay(delay_value, delay_unit, from_time)

        return await self.job_repo.create(
            apply_audit_fields(
                {
                    "rule_id": rule["id"],
                    "enrollment_id": enrollment_id,
                    "step_order": step["step_order"],
                    "customer_id": customer_id,
                    "sender_user_id": rule["sender_user_id"],
                    "scheduled_time": scheduled_time,
                    "status": AutomationJobStatus.PENDING,
                    "subject": step["subject"],
                    "body": step["body"],
                },
                organization_id=organization_id,
                created_by=created_by,
            )
        )

    async def _mark_job(
        self,
        job_id: str,
        organization_id: str,
        job_status: AutomationJobStatus,
        reason: str | None,
        sent_at: datetime | None = None,
    ) -> None:
        payload: dict = {"status": job_status}
        if reason:
            payload["error_message"] = reason
        if sent_at:
            payload["sent_at"] = sent_at
        await self.job_repo.update_by_id(
            item_id=job_id, organization_id=organization_id, payload=payload
        )

    async def _stop_enrollment(
        self, enrollment_id: str, organization_id: str, reason: str
    ) -> None:
        await self.enrollment_repo.update_by_id(
            item_id=enrollment_id,
            organization_id=organization_id,
            payload={"status": AutomationEnrollmentStatus.STOPPED, "stopped_reason": reason},
        )

    # ── Trigger hooks ─────────────────────────────────────────────────────────

    async def trigger_for_customer(
        self,
        *,
        organization_id: str,
        trigger: AutomationTrigger,
        customer_id: str,
        created_by: str,
    ) -> None:
        active_rules = await self.rule_repo.list_active(organization_id=organization_id)
        for rule in active_rules:
            if rule.get("trigger") != trigger:
                continue
            steps = rule.get("steps") or []
            if not steps:
                continue
            first_step = next((s for s in steps if s["step_order"] == 0), steps[0])

            existing = await self.enrollment_repo.get_active_enrollment(
                rule_id=rule["id"], customer_id=customer_id, organization_id=organization_id
            )
            if existing:
                continue

            if not await self._evaluate_conditions(
                rule=rule, customer_id=customer_id, organization_id=organization_id
            ):
                continue

            enrollment = await self.enrollment_repo.create(
                apply_audit_fields(
                    {
                        "rule_id": rule["id"],
                        "customer_id": customer_id,
                        "next_step": 0,
                        "status": AutomationEnrollmentStatus.ACTIVE,
                        "stopped_reason": None,
                    },
                    organization_id=organization_id,
                    created_by=created_by,
                )
            )
            await self._schedule_job(
                rule=rule, step=first_step, enrollment_id=enrollment["id"],
                customer_id=customer_id, organization_id=organization_id, created_by=created_by,
            )

    # ── Worker: process due jobs ──────────────────────────────────────────────

    async def _send_job(self, job: dict) -> None:
        job_id = job["id"]
        organization_id = job["organization_id"]
        customer_id = job["customer_id"]
        sender_user_id = job["sender_user_id"]
        rule_id = job["rule_id"]
        step_order = int(job.get("step_order", 0))
        enrollment_id = job.get("enrollment_id")

        # Fetch rule
        rule = await self.rule_repo.get_by_id(item_id=rule_id, organization_id=organization_id)
        if not rule:
            await self._mark_job(job_id, organization_id, AutomationJobStatus.CANCELLED, "Rule deleted")
            return

        # Skip if rule paused
        if rule.get("status") == AutomationStatus.PAUSED:
            return

        # Enrollment safety checks
        if enrollment_id:
            enrollment = await self.enrollment_repo.get_by_id(
                item_id=enrollment_id, organization_id=organization_id
            )
            if enrollment and enrollment.get("status") != AutomationEnrollmentStatus.ACTIVE:
                await self._mark_job(job_id, organization_id, AutomationJobStatus.CANCELLED, "Enrollment stopped")
                return

            safety = rule.get("safety") or {}

            if safety.get("max_emails"):
                sent_count = await self.job_repo.count_sent_for_enrollment(
                    enrollment_id=enrollment_id, organization_id=organization_id
                )
                if sent_count >= int(safety["max_emails"]):
                    await self._stop_enrollment(enrollment_id, organization_id, "max_reached")
                    await self._mark_job(job_id, organization_id, AutomationJobStatus.CANCELLED, "Max emails reached")
                    return

            if safety.get("stop_if_deal_closed") and self.deal_repo:
                deals = await self.deal_repo.list(
                    organization_id=organization_id, filters={"customer_id": customer_id}
                )
                closed = {"closed_won", "closed_lost"}
                if any(str(d.get("stage", "")).lower() in closed for d in deals):
                    await self._stop_enrollment(enrollment_id, organization_id, "deal_closed")
                    await self._mark_job(job_id, organization_id, AutomationJobStatus.CANCELLED, "Deal closed")
                    return

        # Fetch customer
        customer = await self.customer_repo.get_by_id(
            item_id=customer_id, organization_id=organization_id
        )
        if not customer:
            await self._mark_job(job_id, organization_id, AutomationJobStatus.SKIPPED, "Customer not found")
            return

        customer_email = customer.get("email") or ""
        if not customer_email:
            await self._mark_job(job_id, organization_id, AutomationJobStatus.SKIPPED, "No customer email")
            return

        # Resolve sender name
        token_doc = await self.oauth_token_repo.get_by_user_and_provider(
            user_id=sender_user_id, provider="google"
        )
        sender_name = token_doc.get("connected_email", "") if token_doc else ""
        variables = _build_variables(customer, sender_name)
        subject = _render_template(job.get("subject", ""), variables)
        body_html = _render_template(job.get("body", ""), variables)

        # Send via Gmail
        gmail = GmailProvider(oauth_token_repo=self.oauth_token_repo)
        await gmail.send({
            "to": customer_email,
            "subject": subject,
            "html_body": body_html,
            "sender_user_id": sender_user_id,
        })

        now = utc_now()
        await self._mark_job(job_id, organization_id, AutomationJobStatus.SENT, None, sent_at=now)

        # Increment rule counter
        await self.rule_repo.update_by_id(
            item_id=rule_id, organization_id=organization_id,
            payload={"emails_sent": int(rule.get("emails_sent", 0)) + 1},
        )

        # Advance enrollment to next step
        if enrollment_id:
            steps = rule.get("steps") or []
            next_order = step_order + 1
            next_step = next((s for s in steps if s["step_order"] == next_order), None)

            if next_step:
                await self._schedule_job(
                    rule=rule, step=next_step, enrollment_id=enrollment_id,
                    customer_id=customer_id, organization_id=organization_id,
                    created_by=sender_user_id, from_time=now,
                )
                await self.enrollment_repo.update_by_id(
                    item_id=enrollment_id, organization_id=organization_id,
                    payload={"next_step": next_order},
                )
            else:
                await self.enrollment_repo.update_by_id(
                    item_id=enrollment_id, organization_id=organization_id,
                    payload={"status": AutomationEnrollmentStatus.COMPLETED},
                )

