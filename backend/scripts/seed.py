import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings
from app.models import (
    Clinic,
    Consent,
    Exercise,
    PatientProfile,
    Role,
    SpecialistPatientAssignment,
    User,
)
from app.security import hash_password
from app.store import MongoStore


async def main():
    settings = get_settings()
    store = MongoStore(settings.mongo_url, settings.mongo_db)
    await store.ping()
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
    documents = [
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
    ]
    exercises = [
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
        Exercise(
            id="arm-raise",
            title="Подъём руки",
            module="movement",
            description="Контролируемый подъём руки в комфортной амплитуде.",
            instructions=["Остановитесь при боли.", "Не задерживайте дыхание."],
        ),
    ]
    for collection, model in documents + [("exercises", exercise) for exercise in exercises]:
        existing = await store.find_one(collection, {"id": model.id})
        if not existing:
            await store.insert(collection, model.model_dump(mode="json"))
    store.close()
    print("Seed complete.")


if __name__ == "__main__":
    asyncio.run(main())
