"""Single-person, offline desktop API. Deliberately separate from the legacy cloud API."""

import hmac
import json
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, Protocol
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field


class AnalysisProvider(Protocol):
    """Future trained providers must return provenance and never fabricate measurements."""

    def analyze(self, session: dict) -> dict: ...


class UnavailableAnalysis:
    def analyze(self, session: dict) -> dict:
        return {"status": "not_available", "model_version": None, "metrics": None}


EXERCISES = [
    {
        "id": "arm-forward",
        "type": "movement",
        "name": "Подъём руки перед собой",
        "area": "Рука и плечо",
        "duration": 300,
        "steps": [
            "Сядьте устойчиво. Разместите камеру так, чтобы видеть плечи и руку.",
            "Медленно поднимите руку перед собой только до комфортной высоты.",
            "Опустите руку. Нажмите «Повтор выполнен», если хотите вести счёт.",
        ],
    },
    {
        "id": "arm-side",
        "type": "movement",
        "name": "Отведение руки в сторону",
        "area": "Рука и плечо",
        "duration": 300,
        "steps": [
            "Сядьте устойчиво. Оставьте свободное место рядом с рукой.",
            "Плавно отведите руку в сторону в удобном для вас диапазоне.",
            "Верните руку в исходное положение. Не двигайтесь через боль.",
        ],
    },
    {
        "id": "elbow",
        "type": "movement",
        "name": "Сгибание локтя",
        "area": "Рука",
        "duration": 300,
        "steps": [
            "Сядьте удобно, расслабьте плечо.",
            "Медленно согните руку в локте в комфортном диапазоне.",
            "Плавно разогните руку. Сделайте паузу, когда нужно.",
        ],
    },
    {
        "id": "syllables",
        "type": "speech",
        "name": "Повторение слогов",
        "area": "Речь",
        "duration": 180,
        "steps": [
            "Проверьте микрофон. Камеру можно включить как зеркало.",
            "Произнесите в удобном темпе: ма — мо — му. Па — по — пу.",
            "Сделайте паузу и повторите, если вам комфортно.",
        ],
    },
    {
        "id": "reading",
        "type": "speech",
        "name": "Чтение короткого текста",
        "area": "Речь",
        "duration": 180,
        "steps": [
            "Сядьте удобно. Запись начнётся только после нажатия кнопки.",
            "Прочитайте: «Сегодня тихий день. Я открываю окно. На улице светло. Я говорю в удобном для себя темпе».",
            "Остановите запись и прослушайте её. Правильность речи пока не оценивается.",
        ],
    },
    {
        "id": "phrases",
        "type": "speech",
        "name": "Фразы для общения",
        "area": "Речь",
        "duration": 180,
        "steps": [
            "Выберите удобный темп и громкость. Не напрягайте голос.",
            "Попробуйте сказать: «Мне нужна помощь». «Я хочу отдохнуть». «Мне удобно».",
            "Можно повторить одну фразу или завершить занятие.",
        ],
    },
]
EXERCISE_BY_ID = {item["id"]: item for item in EXERCISES}


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(default="", max_length=80)
    goals: list[Literal["movement", "speech"]] = Field(default_factory=list, max_length=2)
    duration: Literal[5, 10, 15] = 5
    voice: bool = False
    large_text: bool = False
    onboarding_completed: bool = False


class StartSession(BaseModel):
    model_config = ConfigDict(extra="forbid")
    exercise_id: str
    baseline: bool = False


class SessionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    elapsed_seconds: int = Field(ge=0, le=7200)
    manual_reps: int = Field(ge=0, le=1000)
    step: int = Field(ge=0, le=2)
    pain: Literal["none", "mild", "strong"] | None = None
    fatigue: Literal["none", "medium", "strong"] | None = None
    difficulty: Literal["easy", "normal", "hard"] | None = None
    safety_event: Literal["pain", "difficulty"] | None = None
    notes: str = Field(default="", max_length=2000)


def create_desktop_app(data_dir: Path, token: str, renderer_dir: Path | None = None):
    if len(token) < 32:
        raise ValueError("A random per-launch desktop token is required")
    data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    db_path = data_dir / "rehabbridge.sqlite3"

    @contextmanager
    def connection():
        conn = sqlite3.connect(db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    with connection() as db:
        db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY);
            INSERT OR IGNORE INTO schema_version VALUES(1);
            CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS recordings(
                session_id TEXT PRIMARY KEY, mime TEXT NOT NULL, audio BLOB NOT NULL);
        """)
    db_path.chmod(0o600)
    api = FastAPI(title="RehabBridge Desktop", docs_url=None, redoc_url=None, openapi_url=None)
    provider = UnavailableAnalysis()

    @api.middleware("http")
    async def local_access(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            supplied = request.headers.get("authorization", "")
            if not hmac.compare_digest(supplied, f"Bearer {token}"):
                return JSONResponse({"detail": "Desktop access required"}, status_code=401)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; "
            "font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        )
        response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
        return response

    def read_session(db, session_id):
        row = db.execute("SELECT data FROM sessions WHERE id=?", (session_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Session not found")
        return json.loads(row["data"])

    def save_session(db, item):
        db.execute(
            "INSERT OR REPLACE INTO sessions VALUES(?,?)",
            (item["id"], json.dumps(item, ensure_ascii=False)),
        )

    def session_list():
        with connection() as db:
            items = [json.loads(row["data"]) for row in db.execute("SELECT data FROM sessions")]
        return sorted(items, key=lambda item: item["started_at"], reverse=True)

    @api.get("/api/desktop/health")
    def health():
        return {"status": "ok", "mode": "local", "analysis": "not_available", "schema_version": 1}

    @api.get("/api/desktop/exercises")
    def exercises():
        return EXERCISES

    @api.get("/api/desktop/profile")
    def profile():
        with connection() as db:
            row = db.execute("SELECT data FROM profile WHERE id=1").fetchone()
        return json.loads(row["data"]) if row else Profile().model_dump()

    @api.put("/api/desktop/profile")
    def update_profile(body: Profile):
        if body.onboarding_completed and not body.goals:
            raise HTTPException(422, "Choose a goal")
        with connection() as db:
            db.execute("INSERT OR REPLACE INTO profile VALUES(1,?)", (body.model_dump_json(),))
        return body

    @api.get("/api/desktop/sessions")
    def sessions():
        return session_list()

    @api.post("/api/desktop/sessions", status_code=201)
    def start(body: StartSession):
        exercise = EXERCISE_BY_ID.get(body.exercise_id)
        if exercise is None:
            raise HTTPException(422, "Unknown exercise")
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if any(
                json.loads(row["data"])["status"] == "draft"
                for row in db.execute("SELECT data FROM sessions")
            ):
                raise HTTPException(409, "Resume or discard the unfinished session")
            item = {
                "id": str(uuid4()),
                "exercise_id": exercise["id"],
                "name": exercise["name"],
                "type": exercise["type"],
                "baseline": body.baseline,
                "status": "draft",
                "started_at": datetime.now(UTC).isoformat(),
                "completed_at": None,
                "elapsed_seconds": 0,
                "manual_reps": 0,
                "step": 0,
                "pain": None,
                "fatigue": None,
                "difficulty": None,
                "safety_event": None,
                "notes": "",
                "has_audio": False,
                "audio_consent": False,
                "measurement_source": "self_report",
                "analysis": provider.analyze({}),
            }
            save_session(db, item)
        return item

    def update(session_id, body, complete=False):
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            item = read_session(db, session_id)
            if item["status"] != "draft":
                raise HTTPException(409, "Session already completed")
            if complete and (body.pain is None or body.fatigue is None or body.difficulty is None):
                raise HTTPException(422, "Feedback required")
            if complete and body.elapsed_seconds < 1:
                raise HTTPException(422, "Start the session before completing it")
            # Safety events cannot be erased by a subsequent autosave.
            safety = item.get("safety_event") or body.safety_event
            item.update(body.model_dump())
            item["safety_event"] = safety
            if complete:
                item["status"] = "completed"
                item["completed_at"] = datetime.now(UTC).isoformat()
            save_session(db, item)
        return item

    @api.put("/api/desktop/sessions/{session_id}")
    def autosave(session_id: str, body: SessionUpdate):
        return update(session_id, body)

    @api.post("/api/desktop/sessions/{session_id}/complete")
    def complete(session_id: str, body: SessionUpdate):
        return update(session_id, body, complete=True)

    @api.put("/api/desktop/sessions/{session_id}/audio")
    async def upload(session_id: str, request: Request):
        if request.headers.get("x-audio-consent") != "local-recording":
            raise HTTPException(403, "Recording consent required")
        mime = request.headers.get("content-type", "").split(";")[0]
        if mime not in {"audio/webm", "audio/wav", "audio/ogg"}:
            raise HTTPException(415, "Unsupported audio format")
        chunks, size = [], 0
        async for chunk in request.stream():
            size += len(chunk)
            if size > 20 * 1024 * 1024:
                raise HTTPException(413, "Recording too large")
            chunks.append(chunk)
        audio = b"".join(chunks)
        valid = (
            (mime == "audio/webm" and audio.startswith(b"\x1a\x45\xdf\xa3"))
            or (mime == "audio/wav" and audio.startswith(b"RIFF") and audio[8:12] == b"WAVE")
            or (mime == "audio/ogg" and audio.startswith(b"OggS"))
        )
        if len(audio) < 44 or not valid:
            raise HTTPException(422, "Invalid audio container")
        with connection() as db:
            item = read_session(db, session_id)
            if item["type"] != "speech" or item["status"] != "draft":
                raise HTTPException(409, "Cannot attach recording to this session")
            db.execute("INSERT OR REPLACE INTO recordings VALUES(?,?,?)", (session_id, mime, audio))
            item.update(has_audio=True, audio_consent=True)
            save_session(db, item)
        return {"saved": True, "bytes": size}

    @api.get("/api/desktop/sessions/{session_id}/audio")
    def audio(session_id: str):
        with connection() as db:
            row = db.execute(
                "SELECT mime,audio FROM recordings WHERE session_id=?", (session_id,)
            ).fetchone()
        if not row:
            raise HTTPException(404, "Recording not found")
        return Response(content=row["audio"], media_type=row["mime"])

    @api.delete("/api/desktop/sessions/{session_id}", status_code=204)
    def delete(session_id: str):
        with connection() as db:
            read_session(db, session_id)
            db.execute("DELETE FROM recordings WHERE session_id=?", (session_id,))
            db.execute("DELETE FROM sessions WHERE id=?", (session_id,))
        return Response(status_code=204)

    @api.get("/api/desktop/export")
    def export():
        return {
            "schema_version": 1,
            "profile": profile(),
            "sessions": session_list(),
            "note": "Audio is exported separately. All measurements are self-reported.",
        }

    if renderer_dir and renderer_dir.is_dir():
        api.mount("/", StaticFiles(directory=renderer_dir, html=True), name="renderer")
    return api
