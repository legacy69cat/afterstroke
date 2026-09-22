from __future__ import annotations

from app.models import (
    Clinic,
    Consent,
    DailyPlan,
    Exercise,
    PatientProfile,
    PlanItem,
    Role,
    SpecialistPatientAssignment,
    User,
    UserProfile,
)
from app.security import hash_password
from app.store import Store


async def seed_demo_data(store: Store) -> None:
    """Seed deterministic demo data for local/in-memory runs.

    Mongo-backed environments should continue using ``backend/scripts/seed.py``.
    This helper keeps the documented demo accounts available when Docker or a
    local MongoDB daemon is not running.
    """

    clinic = Clinic(id="demo-clinic", name="RehabBridge Demo Clinic")
    doctor = User(
        id="demo-doctor",
        email="doctor@rehabbridge.example.com",
        full_name="Dr. Amina Sadykova",
        role=Role.doctor,
        clinic_id=clinic.id,
        password_hash=hash_password("DoctorDemo123!"),
    )
    patient = PatientProfile(
        id="demo-patient",
        clinic_id=clinic.id,
        full_name="Alex Patient",
        diagnosis_notes=["Состояние после инсульта — данные для демонстрации"],
        limitations=["Не выполнять движения через боль"],
    )
    patient_user = User(
        id="demo-patient-user",
        email="patient@rehabbridge.example.com",
        full_name=patient.full_name,
        role=Role.patient,
        clinic_id=clinic.id,
        patient_id=patient.id,
        password_hash=hash_password("PatientDemo123!"),
    )
    records = [
        ("clinics", clinic),
        ("users", doctor),
        ("users", patient_user),
        ("patients", patient),
        (
            "assignments",
            SpecialistPatientAssignment(
                id="demo-assignment",
                specialist_id=doctor.id,
                patient_id=patient.id,
                clinic_id=clinic.id,
            ),
        ),
        (
            "consents",
            Consent(
                id="demo-audio-consent",
                patient_id=patient.id,
                kind="audio",
                granted=True,
                granted_by=patient_user.id,
            ),
        ),
        (
            "consents",
            Consent(
                id="demo-ai-consent",
                patient_id=patient.id,
                kind="ai_analysis",
                granted=True,
                granted_by=patient_user.id,
            ),
        ),
        (
            "exercises",
            Exercise(
                id="speech-breathing",
                title="Спокойное речевое дыхание",
                module="speech",
                description="Мягкая тренировка выдоха перед короткими фразами.",
                instructions=[
                    "Сядьте устойчиво.",
                    "Сделайте спокойный вдох.",
                    "Произнесите короткую фразу.",
                ],
            ),
        ),
        (
            "exercises",
            Exercise(
                id="arm-raise",
                title="Подъём руки",
                module="movement",
                description="Контролируемый подъём руки в комфортной амплитуде.",
                instructions=["Остановитесь при боли.", "Не задерживайте дыхание."],
            ),
        ),
        (
            "user_profiles",
            UserProfile(
                id="demo-user-profile",
                user_id=patient_user.id,
                recovery_goals=["movement", "speech"],
                current_level="Поднимаю, но с трудом",
                limitations=["Усталость", "Сложность движения"],
                preferred_session_duration=10,
            ),
        ),
        (
            "daily_plans",
            DailyPlan(
                id="demo-daily-plan",
                user_id=patient_user.id,
                items=[
                    PlanItem(
                        id="demo-plan-movement",
                        type="movement",
                        exercise_id="arm-raise-front",
                        title="Подъём руки перед собой",
                        duration=5,
                        safety_notes=["Первое занятие создаёт личную точку отсчёта."],
                    ),
                    PlanItem(
                        id="demo-plan-speech",
                        type="speech",
                        exercise_id="speech-assessment",
                        title="Речевая оценка",
                        duration=3,
                        safety_notes=["Речевая оценка не является диагнозом."],
                    ),
                ],
            ),
        ),
    ]
    for collection, model in records:
        existing = await store.find_one(collection, {"id": model.id})
        if not existing:
            await store.insert(collection, model.model_dump(mode="json"))
