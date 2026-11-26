from typing import Annotated

from fastapi import APIRouter, Depends

from app.auth.dependencies import get_current_teacher
from app.models import Teacher
from app.schemas.auth import TeacherProfile


router = APIRouter(prefix="/api/teacher", tags=["teacher"])


@router.get("/me", response_model=TeacherProfile)
def get_profile(teacher: Annotated[Teacher, Depends(get_current_teacher)]) -> Teacher:
    return teacher
