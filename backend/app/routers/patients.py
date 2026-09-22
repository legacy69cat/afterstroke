from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.access import audit, can_access_patient
from app.models import (
    PatientProfile,
    Role,
    SpecialistPatientAssignment,
    User,
)
from app.security import current_user, require_roles

router = APIRouter(prefix="/patients", tags=["patients"])


class PatientCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    birth_date: date | None = None
    diagnosis_notes: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    emergency_notes: str | None = None
    legacy_child_uuid: str | None = None


@router.post("", response_model=PatientProfile, status_code=201)
async def create_patient(
    payload: PatientCreate,
    request: Request,
    user: User = Depends(
        require_roles(Role.doctor, Role.therapist, Role.clinic_admin, Role.system_admin)
    ),
):
    patient = PatientProfile(clinic_id=user.clinic_id, **payload.model_dump())
    await request.app.state.store.insert("patients", patient.model_dump(mode="json"))
    if user.role in {Role.doctor, Role.therapist}:
        assignment = SpecialistPatientAssignment(
            specialist_id=user.id,
            patient_id=patient.id,
            clinic_id=user.clinic_id,
        )
        await request.app.state.store.insert("assignments", assignment.model_dump(mode="json"))
    await audit(request, user, "patient.create", "patient", patient.id, patient.id)
    return patient


@router.get("", response_model=list[PatientProfile])
async def list_patients(request: Request, user: User = Depends(current_user)):
    store = request.app.state.store
    if user.role == Role.system_admin:
        documents = await store.find_many("patients", {})
    elif user.role == Role.clinic_admin:
        documents = await store.find_many("patients", {"clinic_id": user.clinic_id})
    elif user.role in {Role.doctor, Role.therapist}:
        assignments = await store.find_many(
            "assignments", {"specialist_id": user.id, "active": True}
        )
        documents = []
        for assignment in assignments:
            patient = await store.find_one("patients", {"id": assignment["patient_id"]})
            if patient:
                documents.append(patient)
    elif user.role == Role.patient and user.patient_id:
        patient = await store.find_one("patients", {"id": user.patient_id})
        documents = [patient] if patient else []
    elif user.role == Role.caregiver:
        grants = await store.find_many(
            "caregiver_access", {"caregiver_id": user.id, "active": True}
        )
        documents = []
        for grant in grants:
            patient = await store.find_one("patients", {"id": grant["patient_id"]})
            if patient:
                documents.append(patient)
    else:
        documents = []
    return [PatientProfile.model_validate(document) for document in documents]


@router.get("/{patient_id}", response_model=PatientProfile)
async def get_patient(patient_id: str, request: Request, user: User = Depends(current_user)):
    patient = await can_access_patient(request, user, patient_id)
    await audit(request, user, "patient.read", "patient", patient.id, patient.id)
    return patient


@router.post(
    "/{patient_id}/assignments", response_model=SpecialistPatientAssignment, status_code=201
)
async def assign_specialist(
    patient_id: str,
    specialist_id: str,
    request: Request,
    user: User = Depends(require_roles(Role.clinic_admin, Role.system_admin)),
):
    patient = await can_access_patient(request, user, patient_id)
    specialist_doc = await request.app.state.store.find_one("users", {"id": specialist_id})
    if not specialist_doc or specialist_doc["role"] not in {
        Role.doctor.value,
        Role.therapist.value,
    }:
        raise HTTPException(status_code=422, detail="Specialist not found")
    assignment = SpecialistPatientAssignment(
        specialist_id=specialist_id,
        patient_id=patient.id,
        clinic_id=patient.clinic_id,
    )
    await request.app.state.store.insert("assignments", assignment.model_dump(mode="json"))
    await audit(request, user, "assignment.create", "assignment", assignment.id, patient.id)
    return assignment
