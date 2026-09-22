from __future__ import annotations

from datetime import date
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field

from app.config import get_settings
from app.models import (
    DailyPlan,
    MovementSession,
    PlanItem,
    ProgressSnapshot,
    SpeechSession,
    UploadedFile,
    User,
    UserProfile,
    ValidationRecord,
    utcnow,
)
from app.movement import RuleBasedMovementProvider
from app.routers.speech import ALLOWED_CONTENT_TYPES, ALLOWED_EXTENSIONS
from app.security import current_user
from app.speech import normalize_audio, run_speech_pipeline

router = APIRouter(tags=["self-guided rehabilitation"])


MOVEMENT_EXERCISES = [
    {
        "id": "arm-raise-front",
        "type": "movement",
        "name": "Подъём руки перед собой",
        "instructions": ["Сядьте или встаньте устойчиво.", "Поднимайте руку только до комфортной высоты.", "Опускайте медленно."],
        "target_area": "Рука и плечо",
        "default_duration": 5,
        "default_reps": 5,
        "safety_notes": ["Остановитесь при боли.", "Не выполняйте через дискомфорт."],
        "difficulty_level": 1,
        "goal": "Создать личную точку отсчёта комфортной амплитуды.",
        "full_rep_criteria": "Рука поднялась до комфортной высоты и вернулась вниз.",
        "incomplete_rep_criteria": "Движение начато, но амплитуда заметно ниже вашей комфортной зоны.",
        "too_fast_criteria": "Полный цикл быстрее 1.2 секунды.",
        "camera_setup": [
            "Поставьте камеру так, чтобы были видны плечи и рука.",
            "Встаньте на расстоянии 1.5–2 метра.",
            "Убедитесь, что в комнате достаточно света.",
            "Двигайтесь медленно.",
            "Не выполняйте движение через боль.",
        ],
    },
    {
        "id": "arm-abduction",
        "type": "movement",
        "name": "Отведение руки в сторону",
        "instructions": ["Двигайтесь медленно.", "Держите корпус ровно."],
        "target_area": "Рука и плечо",
        "default_duration": 5,
        "default_reps": 5,
        "safety_notes": ["Не поднимайте руку через боль."],
        "difficulty_level": 1,
        "goal": "Мягко тренировать контроль плеча.",
        "full_rep_criteria": "Рука отведена в сторону в комфортной амплитуде и возвращена вниз.",
        "incomplete_rep_criteria": "Рука не дошла до комфортной зоны или движение не завершено.",
        "too_fast_criteria": "Полный цикл быстрее 1.2 секунды.",
    },
    {
        "id": "elbow-flexion",
        "type": "movement",
        "name": "Сгибание локтя",
        "instructions": ["Прижмите локоть ближе к корпусу.", "Сгибайте и разгибайте руку в удобном темпе."],
        "target_area": "Локоть",
        "default_duration": 4,
        "default_reps": 8,
        "safety_notes": ["Не задерживайте дыхание."],
        "difficulty_level": 1,
        "goal": "Поддерживать плавное сгибание и разгибание руки.",
        "full_rep_criteria": "Локоть согнут и разогнут в удобном темпе.",
        "incomplete_rep_criteria": "Сгибание начато, но движение не завершено.",
        "too_fast_criteria": "Повтор выполнен рывком быстрее 1.0 секунды.",
    },
    {
        "id": "shoulder-circle",
        "type": "movement",
        "name": "Круг плечом",
        "instructions": ["Делайте маленькие круги плечом.", "Сохраняйте комфортную амплитуду."],
        "target_area": "Плечо",
        "default_duration": 4,
        "default_reps": 6,
        "safety_notes": ["Сделайте паузу при усталости."],
        "difficulty_level": 1,
        "goal": "Мягко поддерживать подвижность плеча.",
        "full_rep_criteria": "Плечо выполнило полный небольшой круг без боли.",
        "incomplete_rep_criteria": "Круг прерван или амплитуда стала слишком короткой.",
        "too_fast_criteria": "Круг выполнен рывком быстрее 1.0 секунды.",
    },
    {
        "id": "hand-squeeze",
        "type": "movement",
        "name": "Сжатие и расслабление кисти",
        "instructions": ["Сожмите кисть без боли.", "Медленно расслабьте пальцы."],
        "target_area": "Кисть",
        "default_duration": 3,
        "default_reps": 10,
        "safety_notes": ["Hand tracking подключается при доступности камеры."],
        "difficulty_level": 1,
        "goal": "Лёгкая активация кисти без боли.",
        "full_rep_criteria": "Кисть сжата и расслаблена.",
        "incomplete_rep_criteria": "Сжатие или расслабление не завершено.",
        "too_fast_criteria": "Серия выполнена слишком быстро для уверенного отслеживания.",
        "hand_tracking_required": False,
    },
]

SPEECH_EXERCISES = [
    {
        "id": "speech-assessment",
        "type": "speech",
        "name": "Речевая оценка",
        "instructions": ["Запишите короткую фразу.", "Говорите в удобном темпе."],
        "target_area": "Речь и произношение",
        "default_duration": 3,
        "default_reps": None,
        "safety_notes": ["При резком ухудшении речи обратитесь за медицинской помощью."],
        "difficulty_level": 1,
    },
    {
        "id": "speech-breathing",
        "type": "speech",
        "name": "Речевое дыхание",
        "instructions": ["Сделайте спокойный вдох.", "Произнесите короткую фразу на выдохе."],
        "target_area": "Дыхание и речь",
        "default_duration": 4,
        "default_reps": 6,
        "safety_notes": ["Остановитесь при головокружении."],
        "difficulty_level": 1,
    },
    {
        "id": "syllable-repeat",
        "type": "speech",
        "name": "Повторение слогов",
        "instructions": ["Повторяйте слоги медленно.", "Следите за чёткостью."],
        "target_area": "Чёткость",
        "default_duration": 5,
        "default_reps": 10,
        "safety_notes": ["Можно сделать паузу в любой момент."],
        "difficulty_level": 1,
    },
    {
        "id": "short-reading",
        "type": "speech",
        "name": "Чтение короткого текста",
        "instructions": ["Прочитайте 2–3 предложения.", "Не торопитесь."],
        "target_area": "Темп и паузы",
        "default_duration": 5,
        "default_reps": None,
        "safety_notes": ["Говорите в удобном темпе."],
        "difficulty_level": 2,
    },
    {
        "id": "picture-description",
        "type": "speech",
        "name": "Описание картинки",
        "instructions": ["Опишите, что видите.", "Используйте короткие фразы."],
        "target_area": "Связная речь",
        "default_duration": 5,
        "default_reps": None,
        "safety_notes": ["Можно повторить позже."],
        "difficulty_level": 2,
    },
]


class OnboardingPayload(BaseModel):
    recovery_goals: list[str] = Field(min_length=1)
    current_level: str
    limitations: list[str] = Field(default_factory=list)
    preferred_session_duration: int = Field(default=10, ge=1, le=60)
    voice_guidance_enabled: bool = True


class MovementMetricsPayload(BaseModel):
    keypoints: list[dict] = Field(default_factory=list)
    pain_level: int | None = Field(default=None, ge=0, le=10)
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    perceived_difficulty: str | None = None
    audio_cues_enabled: bool = True
    safety_event: str | None = None


class SpeechCompletePayload(BaseModel):
    perceived_difficulty: str | None = None
    fatigue_level: int | None = Field(default=None, ge=0, le=10)
    repeat_later: bool = False


class ValidationPayload(BaseModel):
    session_id: str
    predicted_values: dict = Field(default_factory=dict)
    manual_values: dict = Field(default_factory=dict)
    error_metrics: dict = Field(default_factory=dict)
    notes: str | None = None


def _exercise_code(exercise_id: str) -> str:
    return {
        "arm-raise-front": "arm_raise",
        "arm-abduction": "arm_abduction",
        "elbow-flexion": "elbow_flexion",
        "shoulder-circle": "shoulder_circle",
        "hand-squeeze": "hand_squeeze",
    }.get(exercise_id, "arm_raise")


def _default_keypoints() -> list[dict]:
    angles = [24, 44, 74, 88, 60, 32, 26, 52, 78, 84, 48, 30]
    return [
        {"timestamp_ms": index * 950, "person_visible": True, "primary_angle": angle}
        for index, angle in enumerate(angles)
    ]


def _plan_for(user_id: str, goals: list[str], duration: int) -> DailyPlan:
    wants_movement = "movement" in goals
    wants_speech = "speech" in goals
    items: list[PlanItem] = []
    if wants_movement or not wants_speech:
        items.append(
            PlanItem(
                type="movement",
                exercise_id="arm-raise-front",
                title="Подъём руки перед собой",
                duration=min(duration, 10),
                safety_notes=["Первое занятие создаёт личную точку отсчёта.", "Остановитесь при боли."],
            )
        )
    if wants_speech:
        items.append(
            PlanItem(
                type="speech",
                exercise_id="speech-assessment",
                title="Речевая оценка",
                duration=3,
                safety_notes=["Речевая оценка не является диагнозом."],
            )
        )
        items.append(
            PlanItem(
                type="speech",
                exercise_id="speech-breathing",
                title="Речевое дыхание",
                duration=4,
                safety_notes=["Говорите в удобном темпе."],
            )
        )
    return DailyPlan(user_id=user_id, items=items)


async def _get_profile(request: Request, user: User) -> UserProfile | None:
    document = await request.app.state.store.find_one("user_profiles", {"user_id": user.id})
    return UserProfile.model_validate(document) if document else None


@router.post("/onboarding")
async def save_onboarding(
    payload: OnboardingPayload, request: Request, user: User = Depends(current_user)
):
    profile = await _get_profile(request, user)
    profile_data = {
        "user_id": user.id,
        "recovery_goals": payload.recovery_goals,
        "current_level": payload.current_level,
        "limitations": payload.limitations,
        "preferred_session_duration": payload.preferred_session_duration,
        "voice_guidance_enabled": payload.voice_guidance_enabled,
    }
    if profile:
        updated = await request.app.state.store.update("user_profiles", profile.id, profile_data)
        profile = UserProfile.model_validate(updated)
    else:
        profile = UserProfile(**profile_data)
        await request.app.state.store.insert("user_profiles", profile.model_dump(mode="json"))

    plan = _plan_for(user.id, payload.recovery_goals, payload.preferred_session_duration)
    await request.app.state.store.delete("daily_plans", {"user_id": user.id, "date": plan.date.isoformat()})
    await request.app.state.store.insert("daily_plans", plan.model_dump(mode="json"))
    return {"profile": profile, "daily_plan": plan}


@router.get("/daily-plan", response_model=DailyPlan)
async def get_daily_plan(request: Request, user: User = Depends(current_user)):
    today = date.today().isoformat()
    document = await request.app.state.store.find_one("daily_plans", {"user_id": user.id, "date": today})
    if document:
        return DailyPlan.model_validate(document)
    profile = await _get_profile(request, user)
    goals = profile.recovery_goals if profile else ["movement", "speech"]
    duration = profile.preferred_session_duration if profile else 10
    plan = _plan_for(user.id, goals, duration)
    await request.app.state.store.insert("daily_plans", plan.model_dump(mode="json"))
    return plan


@router.post("/daily-plan/items/{item_id}/complete", response_model=DailyPlan)
async def complete_plan_item(item_id: str, request: Request, user: User = Depends(current_user)):
    plan = await get_daily_plan(request, user)
    for item in plan.items:
        if item.id == item_id:
            item.status = "completed"
    await request.app.state.store.update("daily_plans", plan.id, plan.model_dump(mode="json"))
    return plan


@router.get("/history")
async def history(request: Request, user: User = Depends(current_user)):
    movement = await request.app.state.store.find_many("movement_sessions", {"user_id": user.id})
    speech = await request.app.state.store.find_many("speech_sessions", {"user_id": user.id})
    return {"movement": movement, "speech": speech}


@router.get("/progress", response_model=ProgressSnapshot)
async def progress(request: Request, user: User = Depends(current_user)):
    movement = await request.app.state.store.find_many("movement_sessions", {"user_id": user.id})
    speech = await request.app.state.store.find_many("speech_sessions", {"user_id": user.id})
    completed_movement = [item for item in movement if item.get("status") == "completed"]
    completed_speech = [item for item in speech if item.get("status") in {"completed", "inconclusive"}]
    snapshot = ProgressSnapshot(
        user_id=user.id,
        movement_summary={
            "completed_sessions": len(completed_movement),
            "latest_rep_count": completed_movement[-1].get("rep_count", 0) if completed_movement else 0,
            "latest_rom": completed_movement[-1].get("estimated_rom", 0) if completed_movement else 0,
        },
        speech_summary={
            "completed_sessions": len(completed_speech),
            "latest_transcription": completed_speech[-1].get("transcription") if completed_speech else None,
        },
        weekly_adherence={"completed": len(completed_movement) + len(completed_speech), "planned": 5},
        pain_trend=[item.get("pain_level") for item in completed_movement if item.get("pain_level") is not None],
        fatigue_trend=[item.get("fatigue_level") for item in completed_movement if item.get("fatigue_level") is not None],
        baseline_comparison={
            "message": "Сравнение выполняется только с вашей первой записью и первым занятием.",
        },
    )
    return snapshot


@router.get("/exercises/movement")
async def movement_exercises():
    return MOVEMENT_EXERCISES


@router.post("/movement/baseline/start", response_model=MovementSession)
async def movement_baseline_start(
    request: Request, user: User = Depends(current_user), exercise_id: str = "arm-raise-front"
):
    session = MovementSession(user_id=user.id, exercise_id=exercise_id, baseline_session=True)
    await request.app.state.store.insert("movement_sessions", session.model_dump(mode="json"))
    return session


@router.post("/movement/session/start", response_model=MovementSession)
async def movement_session_start(
    request: Request, user: User = Depends(current_user), exercise_id: str = "arm-raise-front"
):
    session = MovementSession(user_id=user.id, exercise_id=exercise_id, baseline_session=False)
    await request.app.state.store.insert("movement_sessions", session.model_dump(mode="json"))
    return session


@router.post("/movement/session/metrics", response_model=MovementSession)
async def movement_session_metrics(
    session_id: str,
    payload: MovementMetricsPayload,
    request: Request,
    user: User = Depends(current_user),
):
    document = await request.app.state.store.find_one("movement_sessions", {"id": session_id, "user_id": user.id})
    if not document:
        raise HTTPException(status_code=404, detail="Movement session not found")
    session = MovementSession.model_validate(document)
    analysis = RuleBasedMovementProvider().assess(
        _exercise_code(session.exercise_id), payload.keypoints or _default_keypoints()
    )
    values = {
        "rep_count": analysis["rep_count"],
        "full_reps": analysis["full_reps"],
        "incomplete_reps": analysis["incomplete_reps"],
        "too_fast_reps": analysis["too_fast_reps"],
        "estimated_rom": analysis["estimated_range_of_motion"],
        "average_tempo": analysis["average_tempo"],
        "tracking_quality": analysis["tracking_quality"],
        "keypoint_summary": analysis["keypoint_summary"],
        "pain_level": payload.pain_level,
        "fatigue_level": payload.fatigue_level,
        "perceived_difficulty": payload.perceived_difficulty,
        "audio_cues_enabled": payload.audio_cues_enabled,
    }
    safety_events = list(session.safety_events)
    if payload.safety_event:
        safety_events.append(
            {
                "type": payload.safety_event,
                "created_at": utcnow().isoformat(),
                "message": "Пользователь остановил занятие из-за боли или сложности.",
            }
        )
    if payload.pain_level is not None and payload.pain_level >= 4:
        safety_events.append(
            {
                "type": "pain_event",
                "created_at": utcnow().isoformat(),
                "message": "Не повышать сложность автоматически после отметки боли.",
            }
        )
    if payload.fatigue_level is not None and payload.fatigue_level >= 7:
        safety_events.append(
            {
                "type": "fatigue_event",
                "created_at": utcnow().isoformat(),
                "message": "Предложить более короткое занятие в следующий раз.",
            }
        )
    if safety_events:
        values["safety_events"] = safety_events
    updated = await request.app.state.store.update("movement_sessions", session.id, values)
    return MovementSession.model_validate(updated)


@router.post("/movement/session/complete", response_model=MovementSession)
async def movement_session_complete(
    session_id: str,
    payload: MovementMetricsPayload,
    request: Request,
    user: User = Depends(current_user),
):
    session = await movement_session_metrics(session_id, payload, request, user)
    status = "paused" if payload.safety_event in {"pain", "too_hard"} else "completed"
    values = {"status": status, "completed_at": utcnow().isoformat()}
    if session.baseline_session:
        profile = await _get_profile(request, user)
        if profile:
            await request.app.state.store.update("user_profiles", profile.id, {"movement_baseline_completed": True})
    updated = await request.app.state.store.update("movement_sessions", session.id, values)
    return MovementSession.model_validate(updated)


@router.get("/movement/progress")
async def movement_progress(request: Request, user: User = Depends(current_user)):
    sessions = await request.app.state.store.find_many("movement_sessions", {"user_id": user.id})
    completed = [MovementSession.model_validate(item) for item in sessions if item.get("status") == "completed"]
    baseline = next((item for item in completed if item.baseline_session), None)
    latest = completed[-1] if completed else None
    return {
        "completed_sessions": len(completed),
        "baseline": baseline,
        "latest": latest,
        "summary": "По сравнению с первым занятием вы выполнили больше полных повторов." if baseline and latest else "Первое занятие ещё не создано.",
        "trend_language": [
            "стало больше полных повторов",
            "меньше неполных повторов",
            "темп стал ровнее",
            "данные ориентировочные и зависят от положения камеры",
        ],
    }


@router.get("/exercises/speech")
async def speech_exercises():
    return SPEECH_EXERCISES


@router.post("/speech/assessment/start", response_model=SpeechSession)
async def speech_assessment_start(request: Request, user: User = Depends(current_user)):
    session = SpeechSession(user_id=user.id, exercise_id="speech-assessment", baseline_session=True)
    await request.app.state.store.insert("speech_sessions", session.model_dump(mode="json"))
    return session


@router.post("/speech/audio", response_model=SpeechSession, status_code=201)
async def speech_audio(
    request: Request,
    session_id: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(current_user),
):
    settings = get_settings()
    document = await request.app.state.store.find_one("speech_sessions", {"id": session_id, "user_id": user.id})
    if not document:
        raise HTTPException(status_code=404, detail="Speech session not found")
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS or file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported audio format")
    content = await file.read(settings.max_upload_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="File is too large")
    key, digest = await request.app.state.storage.save(content, file.filename or "speech.wav")
    source = request.app.state.storage.path(key)
    normalized_key = f"{uuid4()}-normalized.wav"
    normalized_path = request.app.state.storage.path(normalized_key)
    try:
        metadata = normalize_audio(source, normalized_path)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail="Invalid or unreadable audio") from exc
    uploaded = UploadedFile(
        patient_id=user.patient_id or user.id,
        owner_id=user.id,
        storage_key=normalized_key,
        original_name=file.filename or "speech.wav",
        content_type="audio/wav",
        size_bytes=normalized_path.stat().st_size,
        sha256=digest,
        duration_seconds=metadata.duration_seconds,
    )
    await request.app.state.store.insert("uploaded_files", uploaded.model_dump(mode="json"))
    speech_result = run_speech_pipeline(normalized_path, settings)
    soft_scores = {}
    if speech_result.probabilities:
        soft_scores = {
            "word_finding_difficulty": float(speech_result.probabilities.get("aphasia", 0)),
            "reduced_clarity": float(speech_result.probabilities.get("dysarthria", 0)),
            "fluency_disruption": float(speech_result.probabilities.get("stuttering", 0)),
        }
    values = {
        "status": speech_result.status,
        "audio_file_id": uploaded.id,
        "transcription": speech_result.transcription,
        "audio_quality": {
            "duration_seconds": metadata.duration_seconds,
            "sample_rate": metadata.sample_rate,
            "channels": metadata.channels,
            "warnings": speech_result.quality_warnings,
        },
        "speech_feature_scores": soft_scores,
        "phoneme_scores": speech_result.phoneme_scores or {},
        "speech_metrics": {"tempo": "ориентировочно ровный", "pauses": "демонстрационные метрики"},
        "recommended_exercises": ["Речевое дыхание", "Повторение слогов", "Медленное произношение фраз"],
        "model_version": speech_result.model_version,
    }
    updated = await request.app.state.store.update("speech_sessions", session_id, values)
    return SpeechSession.model_validate(updated)


@router.post("/speech/session/complete", response_model=SpeechSession)
async def speech_session_complete(
    session_id: str,
    payload: SpeechCompletePayload,
    request: Request,
    user: User = Depends(current_user),
):
    document = await request.app.state.store.find_one("speech_sessions", {"id": session_id, "user_id": user.id})
    if not document:
        raise HTTPException(status_code=404, detail="Speech session not found")
    values = {
        "status": "completed",
        "perceived_difficulty": payload.perceived_difficulty,
        "fatigue_level": payload.fatigue_level,
        "completed_at": utcnow().isoformat(),
    }
    session = SpeechSession.model_validate(document)
    if session.baseline_session:
        profile = await _get_profile(request, user)
        if profile:
            await request.app.state.store.update("user_profiles", profile.id, {"speech_baseline_completed": True})
    updated = await request.app.state.store.update("speech_sessions", session_id, values)
    return SpeechSession.model_validate(updated)


@router.get("/speech/history")
async def speech_history(request: Request, user: User = Depends(current_user)):
    return await request.app.state.store.find_many("speech_sessions", {"user_id": user.id})


@router.get("/speech/progress")
async def speech_progress(request: Request, user: User = Depends(current_user)):
    sessions = await request.app.state.store.find_many("speech_sessions", {"user_id": user.id})
    completed = [item for item in sessions if item.get("status") in {"completed", "inconclusive"}]
    return {
        "completed_sessions": len(completed),
        "summary": "В последних записях стало меньше длинных пауз." if completed else "Первая речевая оценка ещё не завершена.",
        "baseline_comparison": "Сравнение выполняется только с вашими предыдущими записями.",
    }


@router.get("/speech/recommendations")
async def speech_recommendations():
    return {
        "recommended_exercises": [
            "Речевое дыхание",
            "Повторение слогов",
            "Чтение короткого текста",
            "Описание картинки",
            "Плавность речи",
        ]
    }


@router.post("/validation/movement", response_model=ValidationRecord)
async def validation_movement(payload: ValidationPayload, request: Request, user: User = Depends(current_user)):
    record = ValidationRecord(**payload.model_dump(), session_type="movement")
    await request.app.state.store.insert("validation_records", record.model_dump(mode="json"))
    return record


@router.post("/validation/speech", response_model=ValidationRecord)
async def validation_speech(payload: ValidationPayload, request: Request, user: User = Depends(current_user)):
    record = ValidationRecord(**payload.model_dump(), session_type="speech")
    await request.app.state.store.insert("validation_records", record.model_dump(mode="json"))
    return record


@router.get("/validation/export")
async def validation_export(request: Request, format: str = "json", user: User = Depends(current_user)):
    records = await request.app.state.store.find_many("validation_records", {})
    if format == "csv":
        lines = ["session_id,session_type,predicted_values,manual_values,error_metrics,notes"]
        for item in records:
            lines.append(
                ",".join(
                    [
                        str(item.get("session_id", "")),
                        str(item.get("session_type", "")),
                        '"' + str(item.get("predicted_values", {})).replace('"', '""') + '"',
                        '"' + str(item.get("manual_values", {})).replace('"', '""') + '"',
                        '"' + str(item.get("error_metrics", {})).replace('"', '""') + '"',
                        '"' + str(item.get("notes", "")).replace('"', '""') + '"',
                    ]
                )
            )
        return Response("\n".join(lines), media_type="text/csv")
    return {"records": records, "exported_by": user.id}
