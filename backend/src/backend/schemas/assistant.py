from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_MESSAGE_LENGTH = 4000
MAX_CONVERSATION_MESSAGES = 40


class AssistantMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def normalize_content(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message content must not be blank")
        return value


class AssistantChatRequest(BaseModel):
    messages: list[AssistantMessage] = Field(
        min_length=1,
        max_length=MAX_CONVERSATION_MESSAGES,
    )

    @model_validator(mode="after")
    def last_message_is_user(self) -> "AssistantChatRequest":
        if self.messages[-1].role != "user":
            raise ValueError("Last message must be from the user")
        return self


class AssistantPendingActionProposal(BaseModel):
    id: UUID
    action: str
    arguments: dict[str, Any]
    summary: str
    expires_at: datetime


class AssistantChatResponse(BaseModel):
    reply: str
    pending_action: AssistantPendingActionProposal | None = None


class AssistantActionConfirmResponse(BaseModel):
    action_id: UUID
    action: str
    result: dict[str, Any]
