from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.account import (
    AccountBalanceHistory,
    AccountCreate,
    AccountResponse,
    AccountUpdate,
)
from backend.schemas.common import ApiResponse
from backend.services import account_service

router = APIRouter(prefix="/accounts", tags=["accounts"])


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Account not found",
    )


@router.get("/", response_model=ApiResponse[list[AccountResponse]])
async def get_accounts(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    accounts = await account_service.list_accounts(db, current_user.id)
    return {"status": status.HTTP_200_OK, "body": accounts}


@router.post(
    "/",
    response_model=ApiResponse[AccountResponse],
    status_code=status.HTTP_201_CREATED,
)
async def post_account(
    data: AccountCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    account = await account_service.create_account(db, current_user.id, data)
    return {"status": status.HTTP_201_CREATED, "body": account}


@router.patch("/{account_id}", response_model=ApiResponse[AccountResponse])
async def patch_account(
    account_id: UUID,
    data: AccountUpdate,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    account = await account_service.update_account(
        db, current_user.id, account_id, data
    )
    if account is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": account}


@router.delete("/{account_id}", response_model=ApiResponse[dict[str, str]])
async def delete_account_endpoint(
    account_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    deleted = await account_service.delete_account(db, current_user.id, account_id)
    if not deleted:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": {"message": "Account deleted"}}


@router.get(
    "/{account_id}/balance-history",
    response_model=ApiResponse[AccountBalanceHistory],
)
async def get_account_balance_history(
    account_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
):
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="date_from must be before or equal to date_to",
        )
    history = await account_service.get_balance_history(
        db, current_user.id, account_id, date_from, date_to
    )
    if history is None:
        raise _not_found()
    return {"status": status.HTTP_200_OK, "body": history}
