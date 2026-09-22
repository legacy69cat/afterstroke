from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.access import audit, can_access_patient
from app.models import ExerciseSession, SessionMetric, User
from app.security import current_user

router = APIRouter(tags=["sessions", "progress"])


class SessionCreate(BaseModel):
    patient_id: str
    plan_id: str
    exercise_id: str


class SessionComplete(BaseModel):
    status: str = "completed"
    pain_level: int | None = Field(default=None, ge=0, le=10)
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    unable_reason: str | None = None
    metrics: list[SessionMetric] = Field(default_factory=list)


@router.post("/sessions", response_model=ExerciseSession, status_code=201)
async def start_session(
    payload: SessionCreate, request: Request, user: User = Depends(current_user)
):
    await can_access_patient(request, user, payload.patient_id)
    session = ExerciseSession(**payload.model_dump())
    await request.app.state.store.insert("sessions", session.model_dump(mode="json"))
    await audit(request, user, "session.start", "session", session.id, session.patient_id)
    return session


@router.post("/sessions/{session_id}/complete", response_model=ExerciseSession)
async def complete_session(
    session_id: str,
    payload: SessionComplete,
    request: Request,
    user: User = Depends(current_user),
):
    document = await request.app.state.store.find_one("sessions", {"id": session_id})
    if not document:
        raise HTTPException(status_code=404, detail="Session not found")
    session = ExerciseSession.model_validate(document)
    await can_access_patient(request, user, session.patient_id)
    if payload.status not in {"completed", "unable"}:
        raise HTTPException(status_code=422, detail="Invalid session status")
    updated = await request.app.state.store.update(
        "sessions",
        session_id,
        {
            **payload.model_dump(mode="json"),
            "completed_at": datetime.now(UTC).isoformat(),
        },
    )
    await audit(request, user, "session.complete", "session", session_id, session.patient_id)
    return ExerciseSession.model_validate(updated)


@router.get("/progress/{patient_id}")
async def progress(patient_id: str, request: Request, user: User = Depends(current_user)):
    await can_access_patient(request, user, patient_id)
    sessions = await request.app.state.store.find_many("sessions", {"patient_id": patient_id})
    completed = [session for session in sessions if session["status"] == "completed"]
    return {
        "patient_id": patient_id,
        "sessions_total": len(sessions),
        "sessions_completed": len(completed),
        "completion_rate": round(len(completed) / len(sessions), 3) if sessions else 0,
        "recent_sessions": sessions[-10:],
    }
