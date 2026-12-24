from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.budget import (
    BudgetCreate,
    BudgetResponse,
    BudgetUpdate,
)
from backend.schemas.common import ApiResponse
from backend.services import budget_service

router = APIRouter(prefix="/budgets", tags=["budgets"])


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Budget not found",
    )


@router.get("/", response_model=ApiResponse[list[BudgetResponse]])
async def list_budgets_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    period: Annotated[
        str | None, Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")
    ] = None,
):
    budgets = await budget_service.list_budgets(db, current_user.id, period)
    return {"status": status.HTTP_200_OK, "body": budgets}


@router.post(
    "/",
    response_model=ApiResponse[BudgetResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_budget_endpoint(
    data: BudgetCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    budget = await budget_service.create_budget(db, current_user.id, data)
    return {"status": status.HTTP_201_CREATED, "body": budget}


@router.get("/{budget_id}", response_model=ApiResponse[BudgetResponse])
async def get_budget_endpoint(
    budget_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    budget = await budget_service.get_budget(db, current_user.id, budget_id)
    if budget is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": budget}


@router.patch("/{budget_id}", response_model=ApiResponse[BudgetResponse])
async def update_budget_endpoint(
    budget_id: UUID,
    data: BudgetUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    budget = await budget_service.update_budget(
        db, current_user.id, budget_id, data
    )
    if budget is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": budget}


@router.delete("/{budget_id}", response_model=ApiResponse[dict[str, str]])
async def delete_budget_endpoint(
    budget_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    deleted = await budget_service.delete_budget(db, current_user.id, budget_id)
    if not deleted:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": {"message": "Budget deleted"}}
