from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.movement import MovementType
from backend.models.user import User
from backend.schemas.common import ApiResponse
from backend.schemas.movement import (
    MovementCreate,
    MovementResponse,
    MovementSummary,
    MovementUpdate,
)
from backend.services import movement_service

router = APIRouter(prefix="/movements", tags=["movements"])


def _ensure_date_order(date_from: date | None, date_to: date | None) -> None:
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="date_from must be before or equal to date_to",
        )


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
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    movement_type: Annotated[MovementType | None, Query(alias="type")] = None,
    category_id: Annotated[UUID | None, Query()] = None,
    account_id: Annotated[UUID | None, Query()] = None,
):
    _ensure_date_order(date_from, date_to)
    movements = await movement_service.list_movements(
        db,
        current_user.id,
        date_from,
        date_to,
        movement_type,
        category_id,
        account_id,
    )

    return {
        "status": status.HTTP_200_OK,
        "body": movements,
    }


@router.get("/summary", response_model=ApiResponse[MovementSummary])
async def movement_summary_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
):
    _ensure_date_order(date_from, date_to)

    summary = await movement_service.summarize_movements(
        db, current_user.id, date_from, date_to
    )

    return {
        "status": status.HTTP_200_OK,
        "body": summary,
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
    await movement_service.delete_movement(db, current_user.id, movement_id)

    return {
        "status": status.HTTP_200_OK,
        "body": {"message": "Movement deleted"},
    }
