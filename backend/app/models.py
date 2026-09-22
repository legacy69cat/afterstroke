from __future__ import annotations

from datetime import UTC, datetime
from datetime import date as Date
from enum import StrEnum
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, EmailStr, Field


def utcnow() -> datetime:
    return datetime.now(UTC)


class Role(StrEnum):
    patient = "patient"
    doctor = "doctor"
    therapist = "therapist"
    caregiver = "caregiver"
    clinic_admin = "clinic_admin"
    system_admin = "system_admin"


class Document(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class User(Document):
    email: EmailStr
    full_name: str
    role: Role
    clinic_id: str | None = None
    patient_id: str | None = None
    is_active: bool = True
    password_hash: str


class UserPublic(BaseModel):
    id: str
    email: EmailStr
    full_name: str
    role: Role
    clinic_id: str | None = None
    patient_id: str | None = None


class Clinic(Document):
    name: str
    timezone: str = "Asia/Almaty"


class PatientProfile(Document):
    user_id: str | None = None
    clinic_id: str | None = None
    full_name: str
    birth_date: Date | None = None
    diagnosis_notes: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    emergency_notes: str | None = None
    legacy_child_uuid: str | None = None


class UserProfile(Document):
    user_id: str
    recovery_goals: list[Literal["movement", "speech", "cognitive", "fine_motor"]] = Field(
        default_factory=list
    )
    current_level: str | None = None
    limitations: list[str] = Field(default_factory=list)
    preferred_session_duration: int = Field(default=10, ge=1, le=60)
    movement_baseline_completed: bool = False
    speech_baseline_completed: bool = False
    voice_guidance_enabled: bool = True


class SpecialistPatientAssignment(Document):
    specialist_id: str
    patient_id: str
    clinic_id: str | None = None
    active: bool = True


class CaregiverAccess(Document):
    caregiver_id: str
    patient_id: str
    granted_by: str
    scopes: list[str] = Field(default_factory=lambda: ["read"])
    active: bool = True
    expires_at: datetime | None = None


class Consent(Document):
    patient_id: str
    kind: Literal["audio", "video", "ai_analysis", "data_sharing"]
    granted: bool
    granted_by: str
    version: str = "1.0"
    revoked_at: datetime | None = None


class UploadedFile(Document):
    patient_id: str
    owner_id: str
    storage_key: str
    original_name: str
    content_type: str
    size_bytes: int
    sha256: str
    duration_seconds: float | None = None


class Assessment(Document):
    patient_id: str
    assigned_by: str
    module: Literal["speech", "movement", "fine_motor", "cognitive"]
    status: Literal["assigned", "processing", "completed", "inconclusive", "failed"] = "assigned"
    scheduled_for: datetime | None = None
    instructions: str | None = None


class SpeechResult(BaseModel):
    transcription: str | None = None
    detected_features: list[str] = Field(default_factory=list)
    probabilities: dict[str, float] | None = None
    confidence: float | None = None
    phoneme_scores: dict[str, float] | None = None
    quality_warnings: list[str] = Field(default_factory=list)
    model_version: dict[str, str] = Field(default_factory=dict)
    provider_status: dict[str, str] = Field(default_factory=dict)
    disclaimer: str = (
        "Результат является предварительной оценкой признаков, не медицинским диагнозом. "
        "Интерпретация и назначения требуют подтверждения специалиста."
    )
    status: Literal["completed", "inconclusive", "failed"]


class SpeechFeatureScores(BaseModel):
    word_finding_difficulty: float | None = None
    reduced_clarity: float | None = None
    fluency_disruption: float | None = None


class AssessmentResult(Document):
    assessment_id: str
    patient_id: str
    module: str
    data: dict[str, Any]
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None


class Exercise(Document):
    title: str
    module: Literal["speech", "movement", "fine_motor", "cognitive"]
    description: str
    instructions: list[str] = Field(default_factory=list)
    target_area: str | None = None
    default_duration: int = Field(default=5, ge=1, le=60)
    default_reps: int | None = Field(default=None, ge=1, le=200)
    safety_notes: list[str] = Field(default_factory=list)
    difficulty: int = Field(default=1, ge=1, le=5)
    media_url: str | None = None
    active: bool = True


class PlanItem(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    type: Literal["movement", "speech", "cognitive", "fine_motor"]
    exercise_id: str
    title: str
    status: Literal["planned", "completed", "skipped"] = "planned"
    duration: int = Field(default=5, ge=1, le=120)
    difficulty: int = Field(default=1, ge=1, le=5)
    safety_notes: list[str] = Field(default_factory=list)
    source: Literal["system_recommended", "user_selected"] = "system_recommended"


class DailyPlan(Document):
    user_id: str
    date: Date = Field(default_factory=Date.today)
    items: list[PlanItem] = Field(default_factory=list)


class MovementSession(Document):
    user_id: str
    exercise_id: str
    baseline_session: bool = False
    started_at: datetime = Field(default_factory=utcnow)
    status: Literal["started", "completed", "paused"] = "started"
    rep_count: int = 0
    full_reps: int = 0
    incomplete_reps: int = 0
    too_fast_reps: int = 0
    estimated_rom: float = 0
    average_tempo: float = 0
    tracking_quality: float = 0
    pain_level: int | None = Field(default=None, ge=0, le=10)
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    perceived_difficulty: Literal["easy", "normal", "hard"] | None = None
    audio_cues_enabled: bool = True
    safety_events: list[dict[str, Any]] = Field(default_factory=list)
    baseline_comparison: dict[str, float | int | str] = Field(default_factory=dict)
    keypoint_summary: dict[str, Any] = Field(default_factory=dict)
    raw_keypoints_storage_ref: str | None = None
    video_storage_ref: str | None = None
    completed_at: datetime | None = None


class SpeechSession(Document):
    user_id: str
    exercise_id: str | None = None
    baseline_session: bool = False
    status: Literal["started", "processing", "completed", "inconclusive", "failed"] = "started"
    audio_file_id: str | None = None
    transcription: str | None = None
    audio_quality: dict[str, Any] = Field(default_factory=dict)
    speech_feature_scores: dict[str, float] = Field(default_factory=dict)
    phoneme_scores: dict[str, float] = Field(default_factory=dict)
    speech_metrics: dict[str, Any] = Field(default_factory=dict)
    recommended_exercises: list[str] = Field(default_factory=list)
    perceived_difficulty: Literal["easy", "normal", "hard"] | None = None
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    model_version: dict[str, str] = Field(default_factory=dict)
    completed_at: datetime | None = None


class ProgressSnapshot(Document):
    user_id: str
    date: Date = Field(default_factory=Date.today)
    movement_summary: dict[str, Any] = Field(default_factory=dict)
    speech_summary: dict[str, Any] = Field(default_factory=dict)
    weekly_adherence: dict[str, Any] = Field(default_factory=dict)
    pain_trend: list[int] = Field(default_factory=list)
    fatigue_trend: list[int] = Field(default_factory=list)
    baseline_comparison: dict[str, Any] = Field(default_factory=dict)


class ValidationRecord(Document):
    session_id: str
    session_type: Literal["movement", "speech"]
    predicted_values: dict[str, Any] = Field(default_factory=dict)
    manual_values: dict[str, Any] = Field(default_factory=dict)
    error_metrics: dict[str, Any] = Field(default_factory=dict)
    notes: str | None = None


class PlanExercise(BaseModel):
    exercise_id: str
    days_of_week: list[int] = Field(default_factory=list)
    duration_minutes: int = Field(default=10, ge=1, le=120)
    repetitions: int | None = Field(default=None, ge=1, le=1000)
    difficulty: int = Field(default=1, ge=1, le=5)
    restrictions: list[str] = Field(default_factory=list)
    order: int = 0


class RehabilitationPlan(Document):
    patient_id: str
    created_by: str
    title: str
    status: Literal["draft", "active", "paused", "completed"] = "draft"
    exercises: list[PlanExercise] = Field(default_factory=list)
    ai_generated: bool = False
    specialist_confirmed_by: str | None = None
    specialist_comment: str | None = None


class SessionMetric(BaseModel):
    name: str
    value: float | int | str | bool
    unit: str | None = None
    timestamp_ms: int | None = None


class ExerciseSession(Document):
    patient_id: str
    plan_id: str
    exercise_id: str
    status: Literal["started", "completed", "unable"] = "started"
    pain_level: int | None = Field(default=None, ge=0, le=10)
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    unable_reason: str | None = None
    metrics: list[SessionMetric] = Field(default_factory=list)
    completed_at: datetime | None = None


class PatientGoal(Document):
    patient_id: str
    title: str
    target_date: Date | None = None
    status: Literal["active", "achieved", "paused"] = "active"


class Notification(Document):
    user_id: str
    title: str
    body: str
    read_at: datetime | None = None


class AuditLog(Document):
    actor_id: str | None
    action: str
    resource_type: str
    resource_id: str | None = None
    patient_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
