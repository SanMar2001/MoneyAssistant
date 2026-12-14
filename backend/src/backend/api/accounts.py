from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.account import AccountCreate, AccountResponse
from backend.schemas.common import ApiResponse
from backend.services.account_service import create_account, list_accounts

router = APIRouter(prefix="/accounts", tags=["accounts"])


@router.get("/", response_model=ApiResponse[list[AccountResponse]])
async def get_accounts(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    accounts = await list_accounts(db, current_user.id)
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
    account = await create_account(db, current_user.id, data)
    return {"status": status.HTTP_201_CREATED, "body": account}
