from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.auth.security import JWT_ALGORITHM, unauthorized
from app.config import get_settings
from app.database import get_session
from app.models import Teacher


bearer = HTTPBearer(auto_error=False)
DatabaseSession = Annotated[Session, Depends(get_session)]


def get_current_teacher(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    session: DatabaseSession,
) -> Teacher:
    if credentials is None:
        raise unauthorized("Missing bearer token")

    try:
        payload = jwt.decode(
            credentials.credentials,
            get_settings().secret_key.get_secret_value(),
            algorithms=[JWT_ALGORITHM],
            options={"require_exp": True, "require_sub": True},
        )
        teacher_id = int(payload["sub"])
    except (JWTError, ValueError):
        raise unauthorized("Invalid or expired access token") from None

    if not 0 < teacher_id <= 2_147_483_647:
        raise unauthorized("Invalid or expired access token")
    teacher = session.get(Teacher, teacher_id)
    if teacher is None:
        raise unauthorized("Invalid or expired access token")
    return teacher
