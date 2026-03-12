from __future__ import annotations

from enum import Enum


class Environment(str, Enum):
    LOCAL = "local"
    STAGING = "staging"
    PRODUCTION = "production"


class UserRole(str, Enum):
    ADMIN = "admin"
    SALES = "sales"
    SUPPORT = "support"
    VIEWER = "viewer"


class DealStage(str, Enum):
    DISCOVERY = "discovery"
    DISCUSSION = "discussion"
    PROPOSAL = "proposal"
    NEGOTIATION = "negotiation"
    CLOSED_WON = "closed_won"
    CLOSED_LOST = "closed_lost"


class TaskPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class TaskType(str, Enum):
    FOLLOW_UP = "follow_up"
    CALL = "call"
    MEETING = "meeting"
    EMAIL = "email"
    NOTE = "note"
    REMINDER = "reminder"


class SupportStatus(str, Enum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"


class EmailJobType(str, Enum):
    SYSTEM = "system"
    USER = "user"


class EmailJobStatus(str, Enum):
    PENDING = "pending"
    QUEUED = "queued"
    SENT = "sent"
    FAILED = "failed"


class OAuthProvider(str, Enum):
    GOOGLE = "google"


class ActivityType(str, Enum):
    DEAL_CREATED = "deal_created"
    DEAL_STAGE_CHANGED = "deal_stage_changed"
    TASK_CREATED = "task_created"
    TASK_OVERDUE = "task_overdue"
    NOTE_CREATED = "note_created"
    EMAIL_QUEUED = "email_queued"
    AUTOMATION_EMAIL_SENT = "automation_email_sent"


class AutomationTrigger(str, Enum):
    MANUAL = "manual"
    CUSTOMER_CREATED = "customer_created"
    CUSTOMER_STAGE_CHANGED = "customer_stage_changed"
    DEAL_STAGE_CHANGED = "deal_stage_changed"
    DEAL_WON = "deal_won"
    DEAL_LOST = "deal_lost"
    TASK_COMPLETED = "task_completed"


class AutomationStatus(str, Enum):
    ACTIVE = "active"
    PAUSED = "paused"
    DRAFT = "draft"


class AutomationJobStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    SENT = "sent"
    FAILED = "failed"
    SKIPPED = "skipped"
    CANCELLED = "cancelled"


class AutomationEnrollmentStatus(str, Enum):
    ACTIVE = "active"
    COMPLETED = "completed"
    STOPPED = "stopped"


class DelayUnit(str, Enum):
    MINUTES = "minutes"
    HOURS = "hours"
    DAYS = "days"


class ConditionField(str, Enum):
    DEAL_VALUE = "deal_value"
    DEAL_STAGE = "deal_stage"
    DEAL_STATUS = "deal_status"
    CUSTOMER_STATUS = "customer_status"
    CUSTOMER_JOURNEY_STAGE = "customer_journey_stage"
    CUSTOMER_LEAD_STATE = "customer_lead_state"
    COMPANY = "company"


class ConditionOperator(str, Enum):
    GT = "gt"
    LT = "lt"
    EQ = "eq"
    NE = "ne"
    CONTAINS = "contains"


class ScheduleType(str, Enum):
    IMMEDIATELY = "immediately"
    AFTER_HOURS = "after_hours"
    AFTER_DAYS = "after_days"
    SPECIFIC_DATE = "specific_date"


class RepeatType(str, Enum):
    NONE = "none"
    DAILY = "daily"
    WEEKLY = "weekly"
    MONTHLY = "monthly"
