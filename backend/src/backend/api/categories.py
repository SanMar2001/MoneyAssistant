from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.category import (
    CategoryCreate,
    CategoryResponse,
    CategoryUpdate,
)
from backend.schemas.common import ApiResponse
from backend.services import category_service

router = APIRouter(prefix="/categories", tags=["categories"])


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Category not found",
    )


@router.post(
    "/",
    response_model=ApiResponse[CategoryResponse],
    status_code=status.HTTP_201_CREATED,
)
async def create_category_endpoint(
    category_data: CategoryCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    category = await category_service.create_category(
        db, current_user.id, category_data
    )

    return {
        "status": status.HTTP_201_CREATED,
        "body": category,
    }


@router.get("/", response_model=ApiResponse[list[CategoryResponse]])
async def list_categories_endpoint(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    categories = await category_service.list_categories(db, current_user.id)

    return {
        "status": status.HTTP_200_OK,
        "body": categories,
    }


@router.patch("/{category_id}", response_model=ApiResponse[CategoryResponse])
async def update_category_endpoint(
    category_id: UUID,
    category_data: CategoryUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    category = await category_service.update_category(
        db, current_user.id, category_id, category_data
    )

    if category is None:
        raise _not_found()

    return {
        "status": status.HTTP_200_OK,
        "body": category,
    }


@router.delete(
    "/{category_id}",
    response_model=ApiResponse[dict[str, str]],
)
async def delete_category_endpoint(
    category_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    deleted = await category_service.delete_category(
        db, current_user.id, category_id
    )

    if not deleted:
        raise _not_found()

    return {
        "status": status.HTTP_200_OK,
        "body": {"message": "Category deleted"},
    }
