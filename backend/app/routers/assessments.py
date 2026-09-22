from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.access import audit, can_access_patient
from app.models import Assessment, Role, User
from app.security import current_user, require_roles

router = APIRouter(prefix="/assessments", tags=["assessments"])


class AssessmentCreate(BaseModel):
    patient_id: str
    module: str
    instructions: str | None = None


@router.post("", response_model=Assessment, status_code=201)
async def create_assessment(
    payload: AssessmentCreate,
    request: Request,
    user: User = Depends(
        require_roles(Role.doctor, Role.therapist, Role.clinic_admin, Role.system_admin)
    ),
):
    await can_access_patient(request, user, payload.patient_id)
    assessment = Assessment(
        patient_id=payload.patient_id,
        assigned_by=user.id,
        module=payload.module,
        instructions=payload.instructions,
    )
    await request.app.state.store.insert("assessments", assessment.model_dump(mode="json"))
    await audit(request, user, "assessment.assign", "assessment", assessment.id, payload.patient_id)
    return assessment


@router.get("/{assessment_id}", response_model=Assessment)
async def get_assessment(assessment_id: str, request: Request, user: User = Depends(current_user)):
    document = await request.app.state.store.find_one("assessments", {"id": assessment_id})
    if not document:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Assessment not found")
    assessment = Assessment.model_validate(document)
    await can_access_patient(request, user, assessment.patient_id)
    return assessment
