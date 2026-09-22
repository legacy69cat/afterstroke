from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.access import audit, can_access_patient
from app.models import AssessmentResult, User
from app.movement import RuleBasedMovementProvider
from app.security import current_user

router = APIRouter(tags=["movement", "fine-motor", "cognitive"])


class MovementSubmission(BaseModel):
    patient_id: str
    exercise: str
    keypoints: list[dict] = Field(min_length=1)
    video_saved: bool = False


class TaskSubmission(BaseModel):
    patient_id: str
    task: str
    metrics: dict


@router.post("/movement/analyze", response_model=AssessmentResult)
async def analyze_movement(
    payload: MovementSubmission,
    request: Request,
    user: User = Depends(current_user),
):
    await can_access_patient(request, user, payload.patient_id)
    if payload.video_saved:
        raise HTTPException(
            status_code=422,
            detail="Video storage requires a separate consent flow; submit keypoints only",
        )
    data = RuleBasedMovementProvider().assess(payload.exercise, payload.keypoints)
    data["keypoints"] = payload.keypoints
    result = AssessmentResult(
        assessment_id="direct",
        patient_id=payload.patient_id,
        module="movement",
        data=data,
    )
    await request.app.state.store.insert("assessment_results", result.model_dump(mode="json"))
    await audit(
        request, user, "movement.assess", "assessment_result", result.id, payload.patient_id
    )
    return result


async def save_task_result(
    module: str, payload: TaskSubmission, request: Request, user: User
) -> AssessmentResult:
    await can_access_patient(request, user, payload.patient_id)
    result = AssessmentResult(
        assessment_id="direct",
        patient_id=payload.patient_id,
        module=module,
        data={
            "task": payload.task,
            "metrics": payload.metrics,
            "status": "completed",
            "disclaimer": "Показатели являются тренировочными метриками, а не диагнозом.",
        },
    )
    await request.app.state.store.insert("assessment_results", result.model_dump(mode="json"))
    return result


@router.post("/fine-motor/results", response_model=AssessmentResult)
async def fine_motor(payload: TaskSubmission, request: Request, user: User = Depends(current_user)):
    return await save_task_result("fine_motor", payload, request, user)


@router.post("/cognitive/results", response_model=AssessmentResult)
async def cognitive(payload: TaskSubmission, request: Request, user: User = Depends(current_user)):
    return await save_task_result("cognitive", payload, request, user)
