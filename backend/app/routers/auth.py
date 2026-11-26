from fastapi import APIRouter, HTTPException, status
from psycopg.errors import UniqueViolation
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.auth.dependencies import DatabaseSession
from app.auth.security import DUMMY_PASSWORD_HASH, PASSWORD_HASH, create_access_token, unauthorized
from app.models import Teacher
from app.schemas.auth import LoginRequest, RegisterRequest, TeacherProfile, TokenResponse


router = APIRouter(prefix="/api/auth", tags=["auth"])
REGISTRATION_CONFLICTS = {
    "uq_teachers_email": ("EMAIL_ALREADY_EXISTS", "Email is already registered"),
    "uq_teachers_public_slug": ("SLUG_ALREADY_EXISTS", "Public slug is already in use"),
}


@router.post("/register", response_model=TeacherProfile, status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, session: DatabaseSession) -> Teacher:
    teacher = Teacher(
        first_name=body.first_name,
        last_name=body.last_name,
        email=body.email,
        password_hash=PASSWORD_HASH.hash(body.password),
        public_slug=body.public_slug,
        timezone=body.timezone,
    )
    session.add(teacher)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        if isinstance(exc.orig, UniqueViolation):
            conflict = REGISTRATION_CONFLICTS.get(exc.orig.diag.constraint_name)
            if conflict is not None:
                code, message = conflict
                raise HTTPException(status_code=409, detail={"code": code, "message": message}) from exc
        raise

    session.refresh(teacher)
    return teacher


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, session: DatabaseSession) -> TokenResponse:
    teacher = session.scalar(select(Teacher).where(Teacher.email == body.email))
    password_hash = teacher.password_hash if teacher else DUMMY_PASSWORD_HASH
    password_matches = PASSWORD_HASH.verify(body.password, password_hash)
    if teacher is None or not password_matches:
        raise unauthorized("Invalid email or password")

    return TokenResponse(access_token=create_access_token(teacher.id))
