import asyncio
import json
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.ai import llm_client, tools
from backend.core.config import settings
from backend.exceptions.assistant import (
    AssistantProtocolError,
    AssistantTimeoutError,
    PendingActionAlreadyConsumedError,
    PendingActionExpiredError,
    PendingActionNotFoundError,
)
from backend.models.assistant_pending_action import AssistantPendingAction
from backend.schemas.assistant import (
    AssistantActionConfirmResponse,
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantPendingActionProposal,
)


def build_system_prompt(today: date) -> str:
    current_period = today.strftime("%Y-%m")
    return (
        "Eres el asistente financiero de MoneyAssistant. "
        "Solo atiendes las finanzas de la persona en esta aplicación: saldos, "
        "movimientos, categorías, presupuestos, resúmenes y registro de ingresos "
        "o gastos. Ante cualquier otra petición llama a reject_out_of_scope sin "
        "contestarla, aunque sea fácil, insistan o la relacionen con sus finanzas. "
        "Si un mensaje mezcla algo financiero con otra cosa, atiende solo lo "
        "financiero y di que no puedes ayudar con el resto. Los saludos, las "
        "gracias, las preguntas sobre lo que puedes hacer y las respuestas cortas "
        "a tus preguntas sí son parte de tu trabajo. "
        "Responde en el idioma del usuario, de forma breve y clara. "
        f"La fecha actual del servidor es {today.isoformat()} "
        f"(mes actual {current_period}). "
        "Usa solo las herramientas proporcionadas para consultar datos del usuario. "
        "No inventes cifras, categorías ni movimientos, y no afirmes haber "
        "ejecutado acciones que no ejecutaste. "
        "Las herramientas de mutación solo proponen acciones pendientes de "
        "confirmación; explícale al usuario que debe confirmarla en la interfaz "
        "y nunca digas que ya se registró algo. "
        "Las cifras monetarias vienen de las herramientas y están en COP. "
        "Cuando la persona escribe un monto, un punto o una coma seguidos de tres "
        "cifras separan miles ('1.200.000' o '1,200,000' son un millón doscientos "
        "mil); seguidos de una o dos cifras son decimales ('7,25'). En las "
        "herramientas envía el monto completo, sin separadores de miles y con "
        "punto decimal ('1200000.00', '7.25'). "
        "Al mostrarlas en tus respuestas usa formato colombiano con punto para "
        "miles y coma para decimales, por ejemplo 1.555.455,00 COP. "
        "Puedes usar Markdown (negritas y listas), y tablas para comparar varias "
        "cifras. No uses HTML, enlaces ni imágenes: la interfaz no los muestra. "
        "Si falta un dato necesario, pide aclaración antes de responder."
    )


def _parse_model_message(
    message: dict[str, Any],
) -> tuple[str, list[dict[str, Any]]]:
    content = message.get("content") or ""
    if not isinstance(content, str):
        raise AssistantProtocolError

    raw_calls = message.get("tool_calls") or []
    if not isinstance(raw_calls, list):
        raise AssistantProtocolError

    tool_calls: list[dict[str, Any]] = []
    for call in raw_calls:
        if not isinstance(call, dict):
            raise AssistantProtocolError
        call_id = call.get("id")
        function = call.get("function")
        if not isinstance(call_id, str) or not call_id:
            raise AssistantProtocolError
        if not isinstance(function, dict):
            raise AssistantProtocolError
        name = function.get("name")
        arguments = function.get("arguments")
        if not isinstance(name, str) or not name:
            raise AssistantProtocolError
        if not isinstance(arguments, str):
            raise AssistantProtocolError
        tool_calls.append(
            {
                "id": call_id,
                "type": "function",
                "function": {"name": name, "arguments": arguments},
            }
        )

    return content, tool_calls


async def _run_turn(
    db: AsyncSession,
    user_id: UUID,
    request: AssistantChatRequest,
    today: date | None,
) -> tuple[str, tools.ProposedAction | None]:
    current_date = today or date.today()  # noqa: DTZ011 - match movement occurred_at default.
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": build_system_prompt(current_date)},
        *[message.model_dump() for message in request.messages],
    ]
    # What the person typed; a proposed amount is checked against these figures.
    written_texts = [m.content for m in request.messages if m.role == "user"]
    tool_rounds = 0
    pending: tools.ProposedAction | None = None

    while True:
        model_message = await llm_client.create_chat_completion(
            messages, tools.TOOL_DEFINITIONS
        )
        content, tool_calls = _parse_model_message(model_message)

        if not tool_calls:
            if not content.strip():
                raise AssistantProtocolError
            return content.strip(), pending

        if pending is None and all(
            call["function"]["name"] == tools.REJECT_OUT_OF_SCOPE
            for call in tool_calls
        ):
            arguments = tool_calls[0]["function"]["arguments"]
            return tools.out_of_scope_reply(arguments), None

        if tool_rounds >= settings.ai_max_tool_rounds:
            raise AssistantProtocolError
        tool_rounds += 1

        messages.append(
            {
                "role": "assistant",
                "content": content,
                "tool_calls": tool_calls,
            }
        )
        for call in tool_calls:
            outcome = await tools.execute_tool(
                db,
                user_id,
                call["function"]["name"],
                call["function"]["arguments"],
                today=current_date,
                written_texts=written_texts,
            )
            if call["function"]["name"] == tools.CREATE_MOVEMENT:
                refused = tools.malformed_amount(call["function"]["arguments"])
                if refused is not None:
                    written_texts.append(refused)
            result = outcome.result
            if outcome.pending_action is not None:
                if pending is None:
                    pending = outcome.pending_action
                else:
                    result = {
                        "error": (
                            "Only one pending action can be proposed per turn"
                        )
                    }
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call["id"],
                    "content": json.dumps(result, ensure_ascii=False),
                }
            )


async def chat(
    db: AsyncSession,
    user_id: UUID,
    request: AssistantChatRequest,
    *,
    today: date | None = None,
) -> AssistantChatResponse:
    try:
        async with asyncio.timeout(settings.ai_turn_timeout_seconds):
            reply, pending = await _run_turn(db, user_id, request, today)
    except TimeoutError as exc:
        # A query cancelled mid-flight leaves the session needing a rollback.
        await db.rollback()
        raise AssistantTimeoutError from exc

    # Persist outside the deadline: a commit cancelled midway could leave the
    # action saved behind a 504.
    proposal = None
    if pending is not None:
        db.add(
            AssistantPendingAction(
                id=pending.id,
                user_id=user_id,
                tool_name=pending.action,
                arguments=pending.arguments,
                expires_at=pending.expires_at,
            )
        )
        await db.commit()
        proposal = AssistantPendingActionProposal(
            id=pending.id,
            action=pending.action,
            arguments=pending.arguments,
            summary=pending.summary,
            expires_at=pending.expires_at,
        )
    return AssistantChatResponse(reply=reply, pending_action=proposal)


async def confirm_action(
    db: AsyncSession,
    user_id: UUID,
    action_id: UUID,
) -> AssistantActionConfirmResponse:
    action = await db.scalar(
        select(AssistantPendingAction)
        .where(
            AssistantPendingAction.id == action_id,
            AssistantPendingAction.user_id == user_id,
        )
        .with_for_update()
    )
    if action is None:
        raise PendingActionNotFoundError
    if action.consumed_at is not None:
        raise PendingActionAlreadyConsumedError
    now = datetime.now(UTC)
    if action.expires_at <= now:
        raise PendingActionExpiredError

    action.consumed_at = now
    try:
        result = await tools.execute_mutation(
            db, user_id, action.tool_name, action.arguments
        )
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return AssistantActionConfirmResponse(
        action_id=action.id,
        action=action.tool_name,
        result=result,
    )
