from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.dependencies import get_current_user
from backend.core.database import get_db
from backend.models.user import User
from backend.schemas.assistant import (
    AssistantActionConfirmResponse,
    AssistantChatRequest,
    AssistantChatResponse,
)
from backend.schemas.common import ApiResponse
from backend.services import assistant_service

router = APIRouter(prefix="/assistant", tags=["assistant"])


@router.post(
    "/chat",
    response_model=ApiResponse[AssistantChatResponse],
    response_model_exclude_none=True,
)
async def assistant_chat_endpoint(
    data: AssistantChatRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    response = await assistant_service.chat(db, current_user.id, data)
    return {"status": status.HTTP_200_OK, "body": response}


@router.post(
    "/actions/{action_id}/confirm",
    response_model=ApiResponse[AssistantActionConfirmResponse],
)
async def assistant_confirm_action_endpoint(
    action_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    response = await assistant_service.confirm_action(
        db, current_user.id, action_id
    )
    return {"status": status.HTTP_200_OK, "body": response}
