from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.access import audit, can_access_patient
from app.models import Consent, User
from app.security import current_user

router = APIRouter(prefix="/consents", tags=["consents"])


class ConsentRequest(BaseModel):
    patient_id: str
    kind: str
    granted: bool


@router.post("", response_model=Consent, status_code=201)
async def create_consent(
    payload: ConsentRequest, request: Request, user: User = Depends(current_user)
):
    await can_access_patient(request, user, payload.patient_id)
    consent = Consent(
        patient_id=payload.patient_id,
        kind=payload.kind,
        granted=payload.granted,
        granted_by=user.id,
    )
    await request.app.state.store.insert("consents", consent.model_dump(mode="json"))
    await audit(request, user, "consent.record", "consent", consent.id, payload.patient_id)
    return consent


@router.get("/{patient_id}", response_model=list[Consent])
async def list_consents(patient_id: str, request: Request, user: User = Depends(current_user)):
    await can_access_patient(request, user, patient_id)
    documents = await request.app.state.store.find_many("consents", {"patient_id": patient_id})
    return [Consent.model_validate(document) for document in documents]
