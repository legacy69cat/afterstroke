from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile

from app.access import audit, can_access_patient
from app.config import get_settings
from app.models import Assessment, AssessmentResult, UploadedFile, User
from app.security import current_user
from app.speech import normalize_audio, run_speech_pipeline

router = APIRouter(prefix="/speech", tags=["speech"])
ALLOWED_EXTENSIONS = {".wav", ".mp3", ".m4a", ".ogg", ".webm"}
ALLOWED_CONTENT_TYPES = {
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp4",
    "audio/ogg",
    "audio/webm",
    "application/octet-stream",
}


@router.post("/assessments/{assessment_id}/audio", response_model=AssessmentResult, status_code=201)
async def upload_audio(
    assessment_id: str,
    request: Request,
    file: UploadFile = File(...),
    ai_consent: bool = Form(...),
    user: User = Depends(current_user),
):
    settings = get_settings()
    assessment_doc = await request.app.state.store.find_one("assessments", {"id": assessment_id})
    if not assessment_doc:
        raise HTTPException(status_code=404, detail="Assessment not found")
    assessment = Assessment.model_validate(assessment_doc)
    if assessment.module != "speech":
        raise HTTPException(status_code=422, detail="Assessment is not a speech assessment")
    await can_access_patient(request, user, assessment.patient_id)
    if not ai_consent:
        raise HTTPException(
            status_code=422, detail="Explicit AI/audio analysis consent is required"
        )

    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS or file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported audio format")
    content = await file.read(settings.max_upload_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="File is too large")

    consent_documents = await request.app.state.store.find_many(
        "consents", {"patient_id": assessment.patient_id, "granted": True}
    )
    granted_kinds = {
        consent["kind"] for consent in consent_documents if not consent.get("revoked_at")
    }
    if not {"audio", "ai_analysis"}.issubset(granted_kinds):
        raise HTTPException(
            status_code=422,
            detail="Stored audio and AI-analysis consents are required",
        )

    key, digest = await request.app.state.storage.save(content, file.filename or "audio.wav")
    source = request.app.state.storage.path(key)
    normalized_key = f"{uuid4()}-normalized.wav"
    normalized_path = request.app.state.storage.path(normalized_key)
    try:
        metadata = normalize_audio(source, normalized_path)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail="Invalid or unreadable audio") from exc
    if (
        metadata.duration_seconds <= 0
        or metadata.duration_seconds > settings.max_audio_duration_seconds
    ):
        raise HTTPException(status_code=422, detail="Audio duration is outside allowed range")

    uploaded = UploadedFile(
        patient_id=assessment.patient_id,
        owner_id=user.id,
        storage_key=normalized_key,
        original_name=file.filename or "audio.wav",
        content_type="audio/wav",
        size_bytes=normalized_path.stat().st_size,
        sha256=digest,
        duration_seconds=metadata.duration_seconds,
    )
    await request.app.state.store.insert("uploaded_files", uploaded.model_dump(mode="json"))
    speech_result = run_speech_pipeline(normalized_path, settings)
    result = AssessmentResult(
        assessment_id=assessment.id,
        patient_id=assessment.patient_id,
        module="speech",
        data=speech_result.model_dump(mode="json"),
    )
    await request.app.state.store.insert("assessment_results", result.model_dump(mode="json"))
    await request.app.state.store.update(
        "assessments", assessment.id, {"status": speech_result.status}
    )
    await audit(
        request,
        user,
        "speech.assess",
        "assessment_result",
        result.id,
        assessment.patient_id,
        {"status": speech_result.status},
    )
    return result


@router.get("/patients/{patient_id}/results", response_model=list[AssessmentResult])
async def list_speech_results(
    patient_id: str, request: Request, user: User = Depends(current_user)
):
    await can_access_patient(request, user, patient_id)
    documents = await request.app.state.store.find_many(
        "assessment_results", {"patient_id": patient_id, "module": "speech"}
    )
    return [AssessmentResult.model_validate(document) for document in documents]
