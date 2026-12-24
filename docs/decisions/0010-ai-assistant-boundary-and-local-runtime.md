# ADR-0010: Assistant AI boundary, local runtime and typed tools

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Project owner
- **Relates to:** ADR-0001, ADR-0002, ADR-0009, B7, F6, AI-01…03

## Context

B0–B6 and F0–F5/F7 are implemented, but there is no AI integration (AI-00,
AI-01…03). `docs/architecture.md` already fixes the direction: the backend
remains the authority for authentication, ownership, validation, calculations and
persistence; the model may only interpret requests and select from explicitly
exposed tools.

A local OpenAI-compatible inference server is now available in the development
environment (Atomic Chat exposing llama.cpp on `http://127.0.0.1:60255/v1`,
model `AtomicChat/qwen35-9b-Q6_K`). Ollama was previously considered but no
Ollama-specific adapter is required if the boundary uses the OpenAI chat
completions shape.

Probes run on 2026-12-22 against that runtime passed the basic B7 gate:

- normal chat and tool calling (`finish_reason: "tool_calls"`, valid JSON
  arguments) work;
- a second turn fed with a tool result produced a Spanish answer using only the
  returned COP figures;
- an invalid period (`2026-13`) was rejected by the model instead of calling the
  tool;
- an out-of-scope request (creating a movement with only a read tool available)
  did not hallucinate a tool or claim the mutation happened;
- a natural-language month (`diciembre de 2026`) was normalized to `2026-12`;
- with tools available, a greeting did not trigger an unnecessary tool call.

The probes also exposed two behaviors to design around: the model emits
`reasoning_content` (extra tokens and latency, roughly 2–19 s per turn in the
probes) and it does not know the current date unless the server provides it.

## Decision

1. **Runtime and configuration**
   - The backend calls an OpenAI-compatible `POST {AI_BASE_URL}/chat/completions`
     endpoint with `httpx` (already a backend dependency; no new dependency).
   - Runtime location and model are backend-only settings, configured through
     `core/config.py` / environment (for example `AI_BASE_URL`, `AI_MODEL`,
     `AI_TIMEOUT_SECONDS`), with no hardcoded port or model name in domain code.
     They are optional in tests and documented in `backend/.env.example` when
     implemented.
   - Only the backend talks to the model. The browser and BFF never call the
     model runtime directly. The runtime is local in this phase; cloud providers
     and provider API keys are out of scope.
   - The backend injects the current server date/period into the system context
     and resolves relative periods server-side. Correctness must not depend on
     the model knowing today's date.
   - Runtime unavailability (connection failure, HTTP 5xx, missing loaded model)
     and timeouts are normal failure modes mapped to explicit typed errors
     (503/504) without partial writes or raw provider internals.

2. **Orchestration boundary**
   - LLM calls, prompts, the tool loop and tool registry live in a dedicated
     backend assistant/LLM boundary, separate from CRUD routes and services.
     CRUD routes never call the model.
   - An authenticated assistant endpoint (for example `POST /assistant/chat`)
     accepts a user turn validated with Pydantic and returns the assistant reply
     (and, when applicable, a pending confirmation). It derives the actor from
     the bearer token; no `user_id` comes from the model or request body.
   - The server builds the message list, system instructions, tool definitions
     and tool-result messages. Client-supplied messages are limited to prior
     visible user/assistant text; clients cannot inject `system` or `tool`
     messages or tool results.
   - Tool execution happens inside a bounded server-side loop (small maximum
     number of model/tool rounds). The loop stops with a controlled error when
     the limit is reached.
   - Conversation persistence is out of scope for B7; no chat-history table or
     audit log is introduced in this decision.

3. **Typed tool registry**
   - Tools are an explicit, reviewed allowlist registry. Each tool has a name, a
     description and a Pydantic input schema (`extra="forbid"`, bounds and
     formats validated) and calls existing domain services with the
     authenticated actor and session.
   - Money and dates follow ADR-0002: exact decimal strings in tool results,
     ISO `YYYY-MM-DD` dates and `YYYY-MM` periods, no floats.
   - Every invocation revalidates actor identity, ownership and domain rules in
     the service layer. Foreign/unknown identifiers keep the existing non-leaking
     error semantics.
   - Unknown tool names are never executed; malformed arguments are rejected by
     schema validation before reaching any service. Validation failures may be
     returned to the model as a tool error for correction within the bounded
     loop, but never bypass validation.
   - The model never receives database credentials, never executes SQL, shell
     commands, filesystem access or arbitrary Python, and never receives more
     result data than needed to answer.
   - B7 starts read-only with `get_monthly_summary(period?)` backed by the
     existing B4 summary service; an omitted `period` means the current server
     month. Additional read-only tools (categories, accounts/balances, budget
     progress, movement lists) follow the same registry/schema/service rules and
     need tests. Mutation tools are added only under point 4.

4. **Mutations require explicit confirmation**
   - The model never directly executes a mutation. A mutation is exposed only as
     a proposal: the model selects its typed tool, the backend validates the
     arguments and returns a pending action bound to the authenticated owner,
     tool and normalized arguments, with an expiry and single-use semantics.
   - The proposal is shown to the user with the concrete action and values.
     Execution requires a separate explicit authenticated confirmation request;
     prompt text, model output, or a flag in the model conversation cannot
     confirm an action.
   - On confirmation the backend revalidates authentication, ownership and all
     domain invariants and executes the service inside the confirmation
     transaction/flow. Replaying a confirmation must not duplicate the mutation.
   - Missing or ambiguous required values cause a clarification question, not a
     guessed mutation.
   - The first B7 slice is read-only. Before any mutation tool is exposed, the
     server-side pending-action lifecycle (ownership binding, expiry, single-use,
     replay protection, and whatever persistence it needs, with reviewed
     migrations if a table is added) must exist and be covered by tests (AI-03).

5. **Failure isolation and privacy**
   - Timeouts, connection errors, HTTP errors, malformed model JSON, malformed
     or invalid tool arguments, hallucinated tool names and tool-loop exhaustion
     are handled as normal failure modes: no persistence changes, no partial
     assistant action, and a controlled response the frontend can present.
   - No automatic unbounded retries. Retries, if any, are bounded and never apply
     to a confirmed mutation.
   - Do not log raw prompts/responses containing sensitive financial records,
     tokens or secrets. Tool outputs and model errors returned to clients expose
     only what is needed to continue the conversation.
   - Prompt injection is assumed possible: every tool call is still validated,
     authorized and scoped server-side.

6. **Testing**
   - Automated tests mock `httpx` and never require the local model runtime in
     CI. They cover tool allowlist/schema validation, hallucinated tool names,
     malformed JSON, timeout/HTTP failures, bounded loops, cross-owner tool
     arguments, exact money serialization, and confirmation lifecycle
     (ownership binding, expiry, single-use/replay, revalidation).
   - A documented manual smoke check can target the local runtime through the
     same backend settings; it supplements, not replaces, mocked tests.
   - F6 (assistant UI) is a later frontend phase and depends on B7; it will use
     the existing same-origin BFF pattern and never call the model directly.

## Alternatives considered

- **Ollama native API as the boundary:** rejected for now because the verified
  local runtime speaks the OpenAI-compatible API and no Ollama integration
  exists. An adapter can be added later if the runtime changes.
- **Browser calls the local model directly:** rejected; it would expose the
  runtime, bypass backend auth/validation/ownership and complicate CSP/CORS and
  token handling. The backend must assemble prompts and execute tools.
- **Let the model call database queries or generate SQL:** rejected by repository
  rules and architecture; only typed service-backed tools are allowed.
- **Let the model execute mutations after a chat "yes":** rejected; text consent
  is forgeable and indistinguishable from prompt injection. Confirmation must be
  a server-validated action tied to the owner.
- **Persist conversations and pending actions up front:** conversations remain
  deferred; pending-action persistence is implemented only for the bounded
  single-use confirmation lifecycle required by mutation tools.
- **Cloud LLM provider:** rejected for this local-first, privacy-sensitive
  finance application in the current phase.

## Consequences

- Pending mutation confirmations require reviewed persistence: migration
  `e5b1d9c3a742` adds owner-bound `assistant_pending_actions` with expiry and
  single-use consumption. Conversations remain deferred.
- Backend settings, `.env.example` and docs gain AI runtime configuration; the
  existing `httpx` dependency is reused.
- B7 implementation introduces a dedicated backend assistant/tool boundary, an
  authenticated assistant endpoint, explicit confirmation endpoint and mocked
  tests; existing CRUD routes stay unchanged and continue to enforce ownership
  independently.
- F6 can later build the chat UI over the same-origin BFF without touching the
  model runtime or weakening auth.
- AI behavior is treated as unreliable by default: the backend, not the model,
  guarantees validation, authorization, exact money, confirmations and failure
  isolation.

## Implementation status

Accepted 2026-12-22. B7 backend was completed on 2026-12-22:

- Backend-only AI settings (`AI_BASE_URL`, `AI_MODEL`, `AI_TIMEOUT_SECONDS`,
  `AI_MAX_TOOL_ROUNDS`, `AI_PENDING_ACTION_TTL_SECONDS`) live in
  `core/config.py` and `backend/.env.example`. Without runtime configuration the
  chat endpoint returns a typed unavailable error.
- `backend/src/backend/ai/llm_client.py` calls
  `POST {AI_BASE_URL}/chat/completions` with `httpx`, maps timeouts to 504,
  unavailability/non-2xx responses to 503, and malformed responses to 502.
- `backend/src/backend/ai/tools.py` holds the explicit allowlist with Pydantic
  input schemas (`extra="forbid"`), owner-scoped services and exact decimal
  money/date strings: read-only `get_monthly_summary(period?)`,
  `get_categories()`, `get_accounts()`, `get_budgets(period?)` and
  `list_movements(period?, limit?)`; `create_movement` validates income/expense
  arguments and only proposes a pending action with a canonical argument
  snapshot (no movement write during chat).
- `backend/src/backend/services/assistant_service.py` builds the system prompt
  with the current server date/month, runs a bounded server-side tool loop, and
  converts malformed arguments, unknown tools and malformed JSON arguments into
  tool errors returned to the model without executing anything. A pending action
  is persisted only when the chat turn finishes successfully; failed turns leave
  no partial action.
- `POST /assistant/chat` requires authentication and accepts only prior
  user/assistant messages ending with a user turn; clients cannot inject
  system/tool messages. Its response includes `pending_action` (id, action,
  canonical arguments, summary, expiry) when the model proposed a mutation.
- Pending actions persist in `assistant_pending_actions` (migration
  `e5b1d9c3a742`: owner FK, JSONB object CHECK, owner index, guarded downgrade).
  `POST /assistant/actions/{action_id}/confirm` requires a separate authenticated
  request, locks the owner-bound row, rejects foreign/unknown (404), consumed
  (409) and expired (410) actions, and executes the service with the consumption
  marker in the same transaction. Domain validation is re-run at confirmation
  (for example a deleted category → 422) and failures roll back without
  consuming the action. Replays never duplicate the mutation.
- Verification: backend `163 passed` and Ruff clean, including new tests for
  owner-scoped read tools, exact money, invalid/unknown tool calls, bounded
  loops, error mapping, pending-action proposal without writes, explicit
  confirmation, replay protection, expiry, cross-owner isolation, domain
  revalidation/rollback, one pending action per turn and failed-chat
  non-persistence; migration `e5b1d9c3a742` is covered by
  `tests/test_migrations.py` (constraints, downgrade guard and clean downgrade).
  A manual smoke of `llm_client.create_chat_completion` and a real HTTP E2E of
  the read-only slice were verified on 2026-12-22 against the local
  `AtomicChat/qwen35-9b-Q6_K` runtime and a disposable isolated database.
  The full B7 flow was then E2E-verified over HTTP on 2026-12-22 with a logging
  proxy in front of the same real runtime and a disposable database migrated to
  head (16 model requests): unauthenticated 401; all five read-only tools
  owner-scoped with exact owner figures (`1234.56`/`234.56`/`1000.00`,
  budget `500.00`/`234.56`/`265.44`) and no cross-owner `9999.99`;
  `create_movement` proposal persisted without writing; foreign confirmation
  404; own confirmation 200 with exactly one `45.75` movement; replay 409
  without duplicates; expired action 410; and domain revalidation after
  deleting a category 422 with rollback and the action left unconsumed. The
  disposable database was dropped afterwards and the development database was
  untouched.

F6 assistant UI (separate frontend phase) was implemented on 2026-12-23; see
[ADR-0011](0011-frontend-information-architecture.md).

Amendment 2026-12-23 (KI-BE-010): the local model could shorten an amount
("20.000" proposed as `20.00`). The system prompt, the `create_movement` schema
and the validation error now state the amount format, and a deterministic guard
refuses a proposal 1,000 or 1,000,000 times smaller than a figure the person
typed in the conversation, or than a malformed figure the model sent earlier in
the same turn. It never converts an amount. It cannot check amounts written only
in words or with spaces as thousands separators, nor other kinds of misreading,
so the confirmation card remains the control that the person relies on.

## Guardrail de alcance (2026-12-23)

El propietario pidió que el asistente atienda solo las finanzas de la aplicación. El
prompt define el alcance y el modelo rechaza lo demás llamando a
`reject_out_of_scope`; el backend responde entonces un texto fijo en español o inglés,
sin mostrar nada redactado por el modelo ni consultar datos. Si llega junto a una
petición válida, se atiende esa parte. Depende de que el modelo use la señal: reduce las
respuestas ajenas, pero no las garantiza, y no sustituye la autorización de las
herramientas.

Medición con Qwen 3.5 local, 3 repeticiones por caso: 30 de 30 peticiones ajenas
rechazadas y 36 de 36 válidas atendidas.
