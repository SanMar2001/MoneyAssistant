from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.common import ApiResponse
from backend.schemas.movement import (
    MovementCreate,
    MovementResponse,
    MovementUpdate,
)
from backend.services import movement_service

router = APIRouter(prefix="/movements", tags=["movements"])


@router.post(
    "/",
    response_model=ApiResponse[MovementResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_movement_endpoint(
    movement_data: MovementCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    movement = await movement_service.create_movement(
        db, current_user.id, movement_data
    )

    return {
        "status": status.HTTP_201_CREATED,
        "body": movement,
    }


@router.get("/", response_model=ApiResponse[list[MovementResponse]])
async def list_movements_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    movements = await movement_service.list_movements(db, current_user.id)

    return {
        "status": status.HTTP_200_OK,
        "body": movements,
    }


@router.patch("/{movement_id}", response_model=ApiResponse[MovementResponse])
async def update_movement_endpoint(
    movement_id: UUID,
    movement_data: MovementUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    movement = await movement_service.update_movement(
        db, current_user.id, movement_id, movement_data
    )

    return {
        "status": status.HTTP_200_OK,
        "body": movement,
    }


@router.delete(
    "/{movement_id}",
    response_model=ApiResponse[dict[str, str]],
)
async def delete_movement_endpoint(
    movement_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    await movement_service.delete_movement(
        db, current_user.id, movement_id
    )

    return {
        "status": status.HTTP_200_OK,
        "body": {"message": "Movement deleted"},
    }
