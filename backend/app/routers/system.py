from fastapi import APIRouter, Depends, Request

from app.models import User
from app.security import current_user

router = APIRouter(tags=["system"])


@router.get("/users")
async def users(request: Request, user: User = Depends(current_user)):
    return {"current_user": user.id}


@router.get("/clinics")
async def clinics(request: Request, _: User = Depends(current_user)):
    return await request.app.state.store.find_many("clinics", {})


@router.get("/assignments")
async def assignments(request: Request, user: User = Depends(current_user)):
    return await request.app.state.store.find_many("assignments", {"specialist_id": user.id})


@router.get("/reports/{patient_id}")
async def report(patient_id: str, request: Request, _: User = Depends(current_user)):
    results = await request.app.state.store.find_many(
        "assessment_results", {"patient_id": patient_id}
    )
    sessions = await request.app.state.store.find_many("sessions", {"patient_id": patient_id})
    return {
        "patient_id": patient_id,
        "assessment_count": len(results),
        "session_count": len(sessions),
        "disclaimer": "Отчёт содержит предварительные оценки и требует проверки специалистом.",
    }


@router.get("/notifications")
async def notifications(request: Request, user: User = Depends(current_user)):
    return await request.app.state.store.find_many("notifications", {"user_id": user.id})
