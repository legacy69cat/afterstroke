from datetime import UTC, datetime

from fastapi import HTTPException, Request

from app.models import AuditLog, PatientProfile, Role, User


async def can_access_patient(request: Request, user: User, patient_id: str) -> PatientProfile:
    store = request.app.state.store
    document = await store.find_one("patients", {"id": patient_id})
    if not document:
        raise HTTPException(status_code=404, detail="Patient not found")
    patient = PatientProfile.model_validate(document)

    allowed = user.role == Role.system_admin
    if user.role == Role.patient:
        allowed = user.patient_id == patient_id or patient.user_id == user.id
    elif user.role in {Role.doctor, Role.therapist}:
        assignment = await store.find_one(
            "assignments", {"specialist_id": user.id, "patient_id": patient_id, "active": True}
        )
        allowed = assignment is not None
    elif user.role == Role.caregiver:
        access = await store.find_one(
            "caregiver_access",
            {"caregiver_id": user.id, "patient_id": patient_id, "active": True},
        )
        allowed = access is not None and (
            not access.get("expires_at") or access["expires_at"] > datetime.now(UTC)
        )
    elif user.role == Role.clinic_admin:
        allowed = bool(user.clinic_id and user.clinic_id == patient.clinic_id)

    if not allowed:
        raise HTTPException(status_code=403, detail="No access to this patient")
    return patient


async def audit(
    request: Request,
    actor: User | None,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    patient_id: str | None = None,
    metadata: dict | None = None,
) -> None:
    event = AuditLog(
        actor_id=actor.id if actor else None,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        patient_id=patient_id,
        metadata=metadata or {},
    )
    await request.app.state.store.insert("audit_logs", event.model_dump(mode="json"))
