from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.access import audit, can_access_patient
from app.models import Exercise, PlanExercise, RehabilitationPlan, Role, User
from app.security import current_user, require_roles

router = APIRouter(tags=["plans"])


class ExerciseCreate(BaseModel):
    title: str
    module: str
    description: str
    instructions: list[str] = Field(default_factory=list)
    difficulty: int = 1


class PlanCreate(BaseModel):
    patient_id: str
    title: str
    exercises: list[PlanExercise]
    ai_generated: bool = False
    specialist_comment: str | None = None


@router.get("/exercises", response_model=list[Exercise])
async def list_exercises(request: Request, _: User = Depends(current_user)):
    documents = await request.app.state.store.find_many("exercises", {"active": True})
    return [Exercise.model_validate(document) for document in documents]


@router.post("/exercises", response_model=Exercise, status_code=201)
async def create_exercise(
    payload: ExerciseCreate,
    request: Request,
    _: User = Depends(require_roles(Role.therapist, Role.doctor, Role.system_admin)),
):
    exercise = Exercise(**payload.model_dump())
    await request.app.state.store.insert("exercises", exercise.model_dump(mode="json"))
    return exercise


@router.post("/plans", response_model=RehabilitationPlan, status_code=201)
async def create_plan(
    payload: PlanCreate,
    request: Request,
    user: User = Depends(
        require_roles(Role.doctor, Role.therapist, Role.clinic_admin, Role.system_admin)
    ),
):
    await can_access_patient(request, user, payload.patient_id)
    plan = RehabilitationPlan(created_by=user.id, **payload.model_dump())
    await request.app.state.store.insert("plans", plan.model_dump(mode="json"))
    await audit(request, user, "plan.create", "plan", plan.id, plan.patient_id)
    return plan


@router.post("/plans/{plan_id}/confirm", response_model=RehabilitationPlan)
async def confirm_plan(
    plan_id: str,
    request: Request,
    user: User = Depends(require_roles(Role.doctor, Role.therapist)),
):
    document = await request.app.state.store.find_one("plans", {"id": plan_id})
    if not document:
        raise HTTPException(status_code=404, detail="Plan not found")
    plan = RehabilitationPlan.model_validate(document)
    await can_access_patient(request, user, plan.patient_id)
    updated = await request.app.state.store.update(
        "plans",
        plan_id,
        {"status": "active", "specialist_confirmed_by": user.id},
    )
    await audit(request, user, "plan.confirm", "plan", plan_id, plan.patient_id)
    return RehabilitationPlan.model_validate(updated)


@router.get("/plans/patient/{patient_id}", response_model=list[RehabilitationPlan])
async def list_patient_plans(patient_id: str, request: Request, user: User = Depends(current_user)):
    await can_access_patient(request, user, patient_id)
    documents = await request.app.state.store.find_many("plans", {"patient_id": patient_id})
    return [RehabilitationPlan.model_validate(document) for document in documents]
