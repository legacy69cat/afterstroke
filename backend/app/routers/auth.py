from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field

from app.access import audit
from app.config import get_settings
from app.models import Role, User, UserPublic
from app.security import (
    create_token,
    current_user,
    decode_token,
    hash_password,
    hash_token,
    public_user,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=72)
    full_name: str = Field(min_length=2, max_length=120)
    role: Role
    clinic_id: str | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserPublic


async def issue_pair(request: Request, user: User) -> TokenPair:
    settings = get_settings()
    access, _ = create_token(user, "access", timedelta(minutes=settings.access_token_minutes))
    refresh, jti = create_token(user, "refresh", timedelta(days=settings.refresh_token_days))
    await request.app.state.store.insert(
        "refresh_tokens",
        {
            "id": jti,
            "user_id": user.id,
            "token_hash": hash_token(refresh),
            "revoked": False,
        },
    )
    return TokenPair(access_token=access, refresh_token=refresh, user=public_user(user))


@router.post("/register", response_model=TokenPair, status_code=201)
async def register(payload: RegisterRequest, request: Request):
    if payload.role in {Role.clinic_admin, Role.system_admin}:
        raise HTTPException(status_code=403, detail="Administrator roles require an invitation")
    if await request.app.state.store.find_one("users", {"email": payload.email.lower()}):
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name,
        role=payload.role,
        clinic_id=payload.clinic_id,
        password_hash=hash_password(payload.password),
    )
    await request.app.state.store.insert("users", user.model_dump(mode="json"))
    await audit(request, user, "auth.register", "user", user.id)
    return await issue_pair(request, user)


@router.post("/login", response_model=TokenPair)
async def login(payload: LoginRequest, request: Request):
    document = await request.app.state.store.find_one("users", {"email": payload.email.lower()})
    if not document or not verify_password(payload.password, document["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    user = User.model_validate(document)
    await audit(request, user, "auth.login", "user", user.id)
    return await issue_pair(request, user)


@router.post("/refresh", response_model=TokenPair)
async def refresh(payload: RefreshRequest, request: Request):
    token_payload = decode_token(payload.refresh_token, "refresh")
    record = await request.app.state.store.find_one("refresh_tokens", {"id": token_payload["jti"]})
    if (
        not record
        or record.get("revoked")
        or record.get("token_hash") != hash_token(payload.refresh_token)
    ):
        raise HTTPException(status_code=401, detail="Refresh token revoked or reused")
    await request.app.state.store.update("refresh_tokens", record["id"], {"revoked": True})
    user_doc = await request.app.state.store.find_one("users", {"id": token_payload["sub"]})
    if not user_doc:
        raise HTTPException(status_code=401, detail="User not found")
    return await issue_pair(request, User.model_validate(user_doc))


@router.post("/logout", status_code=204)
async def logout(payload: RefreshRequest, request: Request):
    token_payload = decode_token(payload.refresh_token, "refresh")
    record = await request.app.state.store.find_one("refresh_tokens", {"id": token_payload["jti"]})
    if record:
        await request.app.state.store.update("refresh_tokens", record["id"], {"revoked": True})


@router.get("/me", response_model=UserPublic)
async def me(user: User = Depends(current_user)):
    return public_user(user)
