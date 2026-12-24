from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.common import ApiResponse
from backend.schemas.movement import MovementResponse
from backend.schemas.recurring import (
    RecurringDueResponse,
    RecurringGenerationResponse,
    RecurringMovementCreate,
    RecurringMovementResponse,
    RecurringMovementUpdate,
)
from backend.services import recurring_service

router = APIRouter(
    prefix="/recurring-movements", tags=["recurring-movements"]
)


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Recurring movement not found",
    )


@router.get(
    "/", response_model=ApiResponse[list[RecurringMovementResponse]]
)
async def list_recurring_movements_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    templates = await recurring_service.list_recurring_movements(
        db, current_user.id
    )
    return {"status": status.HTTP_200_OK, "body": templates}


@router.post(
    "/",
    response_model=ApiResponse[RecurringMovementResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_recurring_movement_endpoint(
    data: RecurringMovementCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    template = await recurring_service.create_recurring_movement(
        db, current_user.id, data
    )
    return {"status": status.HTTP_201_CREATED, "body": template}


@router.post(
    "/generate",
    response_model=ApiResponse[RecurringGenerationResponse],
)
async def generate_recurring_movements_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    movements = await recurring_service.generate_due_movements(
        db, current_user.id
    )
    result = RecurringGenerationResponse(
        generated_count=len(movements),
        movements=[MovementResponse.model_validate(item) for item in movements],
    )
    return {"status": status.HTTP_200_OK, "body": result}


# Declared before "/{recurring_id}" so "due" is not read as an id.
@router.get("/due", response_model=ApiResponse[RecurringDueResponse])
async def count_due_recurring_movements_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    due_count = await recurring_service.count_due_movements(
        db, current_user.id
    )
    return {"status": status.HTTP_200_OK, "body": {"due_count": due_count}}


@router.get(
    "/{recurring_id}", response_model=ApiResponse[RecurringMovementResponse]
)
async def get_recurring_movement_endpoint(
    recurring_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    template = await recurring_service.get_recurring_movement(
        db, current_user.id, recurring_id
    )
    if template is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": template}


@router.patch(
    "/{recurring_id}",
    response_model=ApiResponse[RecurringMovementResponse],
)
async def update_recurring_movement_endpoint(
    recurring_id: UUID,
    data: RecurringMovementUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    template = await recurring_service.update_recurring_movement(
        db, current_user.id, recurring_id, data
    )
    if template is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": template}


@router.delete(
    "/{recurring_id}", response_model=ApiResponse[dict[str, str]]
)
async def deactivate_recurring_movement_endpoint(
    recurring_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    deactivated = await recurring_service.deactivate_recurring_movement(
        db, current_user.id, recurring_id
    )
    if not deactivated:
        raise _not_found()
    return {
        "status": status.HTTP_200_OK,
        "body": {"message": "Recurring movement deactivated"},
    }
