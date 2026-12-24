# Known issues

**Última revisión:** 2026-12-24.
**Propósito:** registro de hallazgos conocidos que no bloquean la fase en curso, para no perderlos y poder convertirlos en issues de GitHub cuando el proyecto tenga más recorrido.

## Reglas

- Un ítem aquí es un defecto o deuda **verificada**, no una idea de producto ni una decisión abierta (esas viven en [status.md](status.md) §6).
- Si un hallazgo bloquea una fase, regístralo en [status.md](status.md)/[roadmap.md](roadmap.md), no solo aquí.
- Al corregir un ítem: cámbialo a `Resuelto`, anota fecha/commit y actualiza `status.md` si aplica.
- Severidades: `blocker`, `major`, `minor`.
- Origen por defecto: validación independiente de B0/F0 (2026-12-11), salvo que se indique otra cosa.

## Backend

| ID | Sev. | Estado | Hallazgo | Evidencia | Acción sugerida |
|---|---|---|---|---|---|
| KI-BE-001 | minor | Resuelto (2026-12-11) | Tests de B0 aceptan 401 **o** 403 donde el comportamiento real es 401; el assert de `password_hash` usa un mock sin hash (pasa de forma vacía). | `backend/tests/test_users.py`, `backend/tests/test_users_db.py`, `backend/tests/test_auth_db.py` | `HTTPBearer(auto_error=False)` devuelve 401 exacto (con `WWW-Authenticate: Bearer`); asserts con `User` real y `password_hash` ausente en respuestas. |
| KI-BE-002 | major | Resuelto (2026-12-24) | CORS permite configurar `CORS_ORIGINS=["*"]` junto con `allow_credentials=True`. | `backend/src/backend/main.py` | La configuración rechaza `*` y la API no arranca. Regresión en `tests/test_security.py`. |
| KI-BE-003 | major | Resuelto (2026-12-24) | El bootstrap se niega si existe **cualquier** admin, incluso inactivo; posible lockout sin recuperación. | `backend/src/backend/cli/bootstrap_admin.py` | [ADR-0013](decisions/0013-password-change-and-admin-protection.md): el último admin activo no se puede desactivar (409) y `python -m backend.cli.reset_password` reactiva cualquier cuenta. El bootstrap no cambia. |
| KI-BE-004 | minor | Resuelto (2026-12-24) | `JWT_SECRET_KEY` no valida longitud; PyJWT emite warning con claves cortas. | `backend/src/backend/core/config.py` | La API no arranca si la clave mide menos de 32, 48 o 64 bytes (HS256, HS384, HS512), y el error no muestra los valores recibidos. Regresión en `tests/test_security.py`. |
| KI-BE-005 | minor | Abierto | `--password` expone la contraseña en el historial de shell/args (el prompt es la alternativa segura). | `backend/src/backend/cli/bootstrap_admin.py` | Documentar y preferir prompt; evaluar env/secret manager. |
| KI-BE-006 | major | Resuelto (2026-12-24) | Alembic pasa `database_url` sin escapar a `configparser`; contraseñas con `%` rompen el arranque. Preexistente, no de B0. | `backend/alembic/env.py` | `env.py` escapa `%` como `%%`. Regresión en `tests/test_migrations.py`, con la contraseña codificada. |
| KI-BE-007 | minor | Resuelto (2026-12-11) | Faltan tests de: usuario inactivo, token expirado/malformado, downgrade de migraciones, bootstrap, preflight CORS y `DB_ECHO`. | `backend/tests/` | Suite B1 añade inactivo, expirado/malformado, downgrade, bootstrap, preflight CORS y `DB_ECHO`. |
| KI-BE-008 | minor | Resuelto (2026-12-23) | `/health` y el arranque real con `uvicorn` no se habían ejercitado en la validación. | `backend/src/backend/main.py` | Verificado a mano: API levantada con `uvicorn` y `GET /health` → 200. |
| KI-BE-009 | minor | Resuelto (2026-12-24) | Sin política de auto-desactivación del último admin. | `backend/src/backend/services/user_service.py` | [ADR-0013](decisions/0013-password-change-and-admin-protection.md): `DELETE /users/{id}` responde 409 si el destino es el único admin activo, también con peticiones simultáneas. |
| KI-BE-010 | major | Resuelto (2026-12-23) | El asistente podía proponer un monto 1.000 veces menor: con "20.000", el modelo enviaba `"20.000"`, `create_movement` lo rechazaba y el reintento `"20.00"` se aceptaba; con "35000" llegó a enviar `"35.00"` directamente. Corrección: formato de montos explícito en el prompt, el esquema y el error, y una guarda que rechaza (sin convertir) una propuesta 1.000 o 1.000.000 de veces menor que una cifra escrita por la persona, o que una cifra mal formada que el modelo envió antes en el mismo turno. Límites: no revisa montos escritos solo en palabras o con espacios como separador de miles, ni otros errores de lectura; si la conversación tiene una cifra y también su versión mil veces mayor, solo acepta la menor cuando es 100 o más o tiene decimales. La tarjeta de confirmación sigue siendo el control de la persona. | `backend/src/backend/ai/tools.py`, `backend/src/backend/services/assistant_service.py`, `backend/tests/test_assistant.py` | Medido con Qwen 3.5 local. Antes: "20.000" 3 de 8 correctas, 1 errónea y 4 sin propuesta; "35000" 8 de 8. Después, 49 intentos: 45 correctos, 4 sin propuesta y 0 erróneos ("20.000" 8/8, "35000" 8/8, "35.000" 3/5, "1.500.000" 5/5, "20,000" 4/5, "12,50" 5/5, "12.50" 5/5, "veinte mil" 3/3, sugerencia de bienvenida 4/5). La guarda no llegó a activarse en esos 49 intentos; está probada de forma automática. |
| KI-BE-011 | minor | Resuelto (2026-12-23) | El modelo responde con Markdown (`**`, listas) y la interfaz lo mostraba literal. | `frontend/src/components/markdown.tsx` | La interfaz muestra el formato, incluidas tablas; HTML, enlaces e imágenes quedan sin efecto. |
| KI-BE-012 | minor | Abierto | A veces el modelo anuncia que va a proponer un registro y no llama a `create_movement`: no aparece la tarjeta y no se escribe nada. 4 de 49 intentos el 2026-12-23 con Qwen 3.5 local. | `backend/src/backend/services/assistant_service.py` | Reforzar el prompt y medir; la persona puede responder para que lo proponga. |

## Frontend

| ID | Sev. | Estado | Hallazgo | Evidencia | Acción sugerida |
|---|---|---|---|---|---|
| KI-FE-001 | minor | Abierto | ESLint 10 con plugins de `eslint-config-next` declaran peer `≤9`; `npm ci` emite warnings (lint pasa hoy). | `frontend/package.json` | Fijar `eslint ^9` o documentar la tolerancia. |
| KI-FE-002 | major | Resuelto (2026-12-14) | `next dev` añadía bloques generados a `frontend/AGENTS.md` y ensuciaba el árbol de trabajo. | `frontend/next.config.ts` | `agentRules: false` + `experimental.agentUpgrade: false`; `next dev` retiró los bloques y el árbol queda limpio. |
| KI-FE-003 | minor | Resuelto (2026-12-14) | `cacheComponents` y `partialPrefetching` activos sin necesidad en F0; pueden cambiar la semántica de datos/caching en F1. | `frontend/next.config.ts` | Desactivados en F1: ninguna ruta necesita prerender/caching parcial y la ruta privada lee `cookies()`. |
| KI-FE-004 | minor | Resuelto (2026-12-14) | Smoke test superficial: solo valida el heading; no cubre copy ni ausencia de llamadas al backend. | `frontend/src/app/page.test.tsx` | Sustituido en F1 por tests de cliente API, cookie, route handlers (Origin/401) y formulario de login. |
| KI-FE-005 | minor | Resuelto (2026-12-17) | Sin workflow de CI; F0 se validó solo localmente. | `.github/workflows/ci.yml` | Workflow CI frontend con Node 20: `npm ci`, lint, test y build. |
| KI-FE-006 | minor | Resuelto (2026-12-17) | Stack muy reciente (Next 16.5, React 19.3, ESLint 10, Vitest 4, Tailwind 4): riesgo de cambios incompatibles. | `frontend/package.json`, `frontend/.nvmrc` | `engines.node >=20` y `.nvmrc` con Node 20. |

## Dominio y API

| ID | Sev. | Estado | Hallazgo | Evidencia | Acción sugerida |
|---|---|---|---|---|---|
| KI-DOM-001 | major | Resuelto (2026-12-11) | FKs `Movement.category_id` / `Category` sin `ondelete`; riesgo de borrar categorías referenciadas. | `backend/src/backend/models/` | Nueva revisión `57a9a9ae0a94`: FK `fk_movements_category_id_categories` con `ON DELETE RESTRICT`; servicio y tests bloquean el borrado (incluye soft-deleted). |
| KI-DOM-002 | minor | Abierto | `Movement.user_id` tiene índice simple y compuesto (`user_id`, `occurred_at`); posible redundancia. | `backend/src/backend/models/movement.py` | Evaluar eliminar el simple en una migración futura. |
| KI-DOM-003 | major | Resuelto (2026-12-11) | `Movement.type` usaba `SQLEnum(MovementType)` (persistía nombres `INCOME`/`EXPENSE`) mientras el tipo PostgreSQL `movementtype` usa `income`/`expense`; insertar/leer `Movement` por ORM fallaba. | `backend/src/backend/models/movement.py` | `SQLEnum(..., values_callable=...)` persiste/lee los valores lowercase; sin cambio de esquema. Regresión en `tests/test_categories_db.py` (`test_movement_orm_roundtrip_matches_postgres_enum`). |
| KI-API-001 | minor | Abierto | API sin versión ni metadatos. | `backend/src/backend/main.py` | Versionar antes de exponer la API a otros clientes. |
| KI-DOC-001 | minor | Abierto | Riesgo de deriva docs↔código en cada fase. | — | Mantener la regla de actualizar `status.md`, `architecture.md` y `README.md` al cerrar fase. |
