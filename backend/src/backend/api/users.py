from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user, require_role
from backend.core.database import get_db
from backend.core.roles import UserRole
from backend.core.security import create_access_token
from backend.models.user import User
from backend.schemas.auth import TokenResponse
from backend.schemas.common import ApiResponse
from backend.schemas.user import PasswordChange, UserCreate, UserResponse
from backend.services.user_service import (
    change_password,
    create_user,
    delete_user,
    get_users,
)

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me")
async def get_me(
    current_user: Annotated[User, Depends(get_current_user)],
):
    return {
        "status": status.HTTP_200_OK,
        "body": {
            "id": current_user.id,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "role": current_user.role,
            "active": current_user.active,
        },
    }


@router.post("/me/password", response_model=TokenResponse)
async def change_password_endpoint(
    data: PasswordChange,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> TokenResponse:
    await change_password(
        db, current_user, data.current_password, data.new_password
    )
    # Every earlier token is now rejected; this one keeps the caller signed in.
    return TokenResponse(
        access_token=create_access_token(
            {"sub": str(current_user.id), "ver": current_user.token_version}
        )
    )


@router.post(
    "/",
    response_model=ApiResponse[UserResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_user_endpoint(
    user_data: UserCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(UserRole.ADMIN))],
):
    user = await create_user(db, user_data)

    return {
        "status": status.HTTP_201_CREATED,
        "body": user,
    }


@router.get("/", response_model=ApiResponse[list[UserResponse]])
async def get_users_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(UserRole.ADMIN))],
):
    users = await get_users(db)
    return {
        "status": status.HTTP_200_OK,
        "body": users,
    }


@router.delete("/{user_id}", response_model=ApiResponse[UserResponse | None])
async def delete_user_endpoint(
    user_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(require_role(UserRole.ADMIN))],
):
    user = await delete_user(db, user_id)
    if user is None:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={
                "status": status.HTTP_404_NOT_FOUND,
                "body": {
                    "message": "User not found",
                },
            },
        )
    return {
        "status": status.HTTP_200_OK,
        "body": user,
    }
