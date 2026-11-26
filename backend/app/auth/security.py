from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from jose import jwt
from passlib.hash import pbkdf2_sha256

from app.config import get_settings


JWT_ALGORITHM = "HS256"
TOKEN_LIFETIME = timedelta(hours=1)
PASSWORD_HASH = pbkdf2_sha256.using(rounds=600_000)
DUMMY_PASSWORD_HASH = PASSWORD_HASH.hash("unused-login-password")


def create_access_token(teacher_id: int) -> str:
    expires_at = datetime.now(timezone.utc) + TOKEN_LIFETIME
    return jwt.encode(
        {"sub": str(teacher_id), "exp": expires_at},
        get_settings().secret_key.get_secret_value(),
        algorithm=JWT_ALGORITHM,
    )


def unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )
