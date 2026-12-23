from typing import Any

import httpx

from backend.core.config import settings
from backend.exceptions.assistant import (
    AssistantProtocolError,
    AssistantTimeoutError,
    AssistantUnavailableError,
)


async def create_chat_completion(
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
) -> dict[str, Any]:
    base_url = (settings.ai_base_url or "").strip().rstrip("/")
    model = (settings.ai_model or "").strip()
    if not base_url or not model:
        raise AssistantUnavailableError

    url = f"{base_url}/chat/completions"
    payload = {
        "model": model,
        "messages": messages,
        "tools": tools,
        "tool_choice": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
            response = await client.post(url, json=payload)
    except httpx.TimeoutException as exc:
        raise AssistantTimeoutError from exc
    except httpx.HTTPError as exc:
        raise AssistantUnavailableError from exc

    if response.status_code >= 400:
        raise AssistantUnavailableError

    try:
        data = response.json()
        choices = data["choices"]
        if not isinstance(choices, list) or not choices:
            raise TypeError("Missing choices")
        message = choices[0]["message"]
        if not isinstance(message, dict):
            raise TypeError("Missing message")
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        raise AssistantProtocolError from exc

    return message
