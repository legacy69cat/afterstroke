from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt

from app.config import get_settings
from app.models import Role, User, UserPublic

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_token(user: User, token_type: str, lifetime: timedelta) -> tuple[str, str]:
    settings = get_settings()
    jti = str(uuid4())
    now = datetime.now(UTC)
    payload = {
        "sub": user.id,
        "role": user.role.value,
        "type": token_type,
        "jti": jti,
        "iat": now,
        "exp": now + lifetime,
        "nonce": secrets.token_hex(4),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm), jti


def decode_token(token: str, expected_type: str | None = None) -> dict:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired token") from exc
    if expected_type and payload.get("type") != expected_type:
        raise HTTPException(status_code=401, detail="Invalid token type")
    return payload


async def current_user(request: Request, token: str = Depends(oauth2_scheme)) -> User:
    payload = decode_token(token, "access")
    document = await request.app.state.store.find_one("users", {"id": payload["sub"]})
    if not document or not document.get("is_active", True):
        raise HTTPException(status_code=401, detail="User is inactive or missing")
    return User.model_validate(document)


def require_roles(*roles: Role):
    async def dependency(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient role")
        return user

    return dependency


def public_user(user: User) -> UserPublic:
    return UserPublic.model_validate(user.model_dump())
