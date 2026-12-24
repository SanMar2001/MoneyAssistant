# Estado del proyecto y trazabilidad

**Última revisión:** 2026-12-24. ADR-0013 (contraseñas y protección del admin) implementado y verificado el 2026-12-24 con una base desechable: backend 208 tests y Ruff; frontend 363 tests, lint y build. El mismo día se agregó el bloqueo de 5 minutos tras 3 contraseñas incorrectas (migración `a9d4e7b20c61`; backend 212 pruebas). La base local de desarrollo está en `a9d4e7b20c61` (head). Backend B0–B6 y B7 completos; frontend F0–F7 implementados; F6 (UI del asistente, `/assistant`) quedó implementada el 2026-12-23; el propietario la probó en el navegador ese día y pidió ajustes, ya aplicados (FE-16 y AI-04). Ejecución del 2026-12-23: backend 186 tests y Ruff; frontend 334 tests, lint y build. B6 backend/API, migración `c4a8e2f19b70` y tests quedaron implementados el 2026-12-18. La fase frontend posterior de presupuestos y movimientos recurrentes (UI `/budgets`, `/recurring-movements` e integración de presupuestos del mes en `/`, con Route Handlers same-origin y tests) quedó implementada el 2026-12-22: frontend 247 tests, lint y build en verde. La UI B6 está cubierta por tests automatizados y se recorrió en navegador contra backend real el 2026-12-24 (FE-19 y FE-20). La base local de desarrollo está migrada a `e5b1d9c3a742` (B7), aplicada el 2026-12-23 con autorización del propietario. La BD E2E desechable de B5.1 se verificó en BD temporal/desechable. ADR-0008, ADR-0009 y ADR-0010 están aceptados. B7/ADR-0010 quedó implementado el 2026-12-22: runtime OpenAI-compatible local, `POST /assistant/chat` autenticado con bucle acotado, tools read-only `get_monthly_summary`/`get_categories`/`get_accounts`/`get_budgets`/`list_movements`, y mutación `create_movement` solo como acción pendiente persistida (TTL, un solo uso, ownership) confirmada explícitamente vía `POST /assistant/actions/{id}/confirm`; backend 163 tests y Ruff en verde. E2E HTTP real completo de B7 verificado el 2026-12-22 contra backend, BD aislada/desechable migrada a head y runtime Qwen 3.5 real (16 peticiones al modelo): 401 sin auth, 5 tools read-only owner-scoped con cifras exactas, propuesta de gasto sin escritura, confirmación ajena→404, confirmación propia→200 con un único movimiento, replay→409 sin duplicado, acción expirada→410 y revalidación de dominio fallida→422 con rollback; la BD desechable se eliminó y la BD de desarrollo no se tocó.
**Propósito:** registro vivo de qué está hecho, qué falta, qué hay que probar y qué hay que validar. Es la fuente de verdad del trabajo pendiente; actualiza este archivo cuando cambie el estado real del código, no la intención.

> El orden de ejecución, las fases y las prioridades viven en [roadmap.md](roadmap.md). Este archivo registra el estado; el roadmap planifica qué viene después.

> Regla: aquí solo entra lo verificado inspeccionando el código. Si algo es una propuesta o una idea, va en la sección [Decisiones abiertas](#decisiones-abiertas), no en "Hecho".

## Leyenda

| Estado | Significado |
|---|---|
| ✅ Hecho | Implementado en el código actual y coherente con la documentación. |
| 🟡 Parcial | Existe una base, pero falta una parte o hay una incongruencia. |
| ⛔ Pendiente | No existe. |
| 🔎 A validar | Requiere prueba manual/automatizada antes de darlo por bueno. |
| 🐞 Defecto | El código contradice un ADR o una expectativa de seguridad. |

IDs (`BE-*`, `FE-*`, `AI-*`, `OPS-*`) sirven para referenciar el ítem en commits, issues y PRs.

## 1. Inventario de lo implementado

### Backend

| ID | Estado | Ítem | Evidencia |
|---|---|---|---|
| BE-APP-01 | ✅ | App FastAPI con `/health` y routers registrados | `backend/src/backend/main.py` |
| BE-AUTH-01 | ✅ | Hash de contraseñas con `pwdlib` (Argon2) | `core/security.py` |
| BE-AUTH-02 | ✅ | Emisión de JWT y validación bearer; rechaza usuario inactivo | `core/security.py:10`, `api/dependencies.py` |
| BE-AUTH-03 | ✅ | Login de usuario; HTTP 401 real y `TokenResponse` | `api/auth.py`, `schemas/auth.py`, `tests/test_auth.py` |
| BE-AUTH-04…12 | ✅ | Endurecimiento B0: authz de `/users`, desactivación, JWT allowlist, CORS, `echo`, bootstrap admin, password, claims | `api/`, `core/`, `cli/bootstrap_admin.py`, `tests/` |
| BE-AUTHZ-01 | ✅ | Dependencia `require_role` para ADMIN | `api/dependencies.py:97` |
| BE-USER-01 | ✅ | Modelo `User` (UUID, email único, rol, `active`, timestamps) | `models/user.py` |
| BE-USER-02 | ✅ | Servicio de usuario: crear, listar, desactivar, autenticar | `services/user_service.py` |
| BE-USER-03 | ✅ | Endpoints `/users` (`me`, crear, listar, desactivar) | `api/users.py` |
| BE-DOM-01 | ✅ | Modelo `Category` con `user_id` y unicidad `(user_id, name)` | `models/category.py` |
| BE-DOM-02 | ✅ | Modelo `Movement` con `user_id`, tipo, `NUMERIC(14,2)`, `currency`, `occurred_at`, `deleted_at`, `created_at` | `models/movement.py` |
| BE-DB-01 | ✅ | SQLAlchemy async + `asyncpg`, sesión por request | `core/database.py` |
| BE-MIG-01 | ✅ | Migración users | `alembic/versions/4c0939cca21c_*` |
| BE-MIG-02 | ✅ | Migración categories + movements | `alembic/versions/072ae66ec1ce_*` |
| BE-MIG-03 | ✅ | Migración ownership + money/dates/audit | `alembic/versions/798da5c8dae3_*` |
| BE-MIG-04 | ✅ | Migración FK `movements.category_id` con `ON DELETE RESTRICT` | `alembic/versions/57a9a9ae0a94_*` |
| BE-MIG-05 | ✅ | Migración B6 `c4a8e2f19b70`: tablas `budgets` y `recurring_movements`, columnas/FKs/CHECKs/UNIQUE de ocurrencias recurrentes en `movements`, `uq_categories_id_user_id`; upgrade/downgrade con guarda de datos revisados | `alembic/versions/c4a8e2f19b70_add_budgets_and_recurring_movements.py`, `tests/test_migrations.py` |
| BE-MIG-06 | ✅ | Migración B7 `e5b1d9c3a742`: tabla `assistant_pending_actions` con FK a `users`, `arguments` JSONB con CHECK de objeto, índice por owner y guarda de downgrade con filas pendientes | `alembic/versions/e5b1d9c3a742_add_assistant_pending_actions.py`, `tests/test_migrations.py` |
| BE-MIG-07 | ✅ | Migración `f3a7c1e85d29`: `users.token_version` (`INTEGER NOT NULL DEFAULT 0`); el downgrade solo quita la columna | `alembic/versions/f3a7c1e85d29_add_user_token_version.py`, `tests/test_migrations.py` |
| BE-MIG-08 | ✅ | Migración `a9d4e7b20c61`: `users.failed_login_attempts` y `users.locked_until` (bloqueo de 5 minutos tras 3 fallos, enmienda de ADR-0013) | `alembic/versions/a9d4e7b20c61_add_user_login_lockout.py`, `tests/test_login_lockout_db.py` |
| BE-BUD-01 | ✅ | B6: CRUD owner-scoped de presupuestos mensuales por categoría con `spent`/`remaining` derivados (solo gastos activos de esa categoría/mes; sin arrastre entre meses), unicidad `(user_id, category_id, period)` y cascada al borrar la categoría | `models/budget.py`, `services/budget_service.py`, `api/budgets.py`, `tests/test_budgets_db.py` |
| BE-REC-01 | ✅ | B6: CRUD/desactivación owner-scoped de plantillas recurrentes mensuales income/expense y `POST /recurring-movements/generate` explícito e idempotente (día ajustado a fin de mes, corte en `min(end_date, today)`, soft-deleted no se recrea); categoría/cuenta con plantilla activa → 409 | `models/recurring_movement.py`, `services/recurring_service.py`, `api/recurring_movements.py`, `tests/test_recurring_db.py` |
| BE-AST-01 | ✅ | B7/ADR-0010 completo: runtime OpenAI-compatible local configurable (`AI_BASE_URL`, `AI_MODEL`, timeout por llamada, límite total por turno, rondas, TTL de acciones), `POST /assistant/chat` autenticado con mensajes user/assistant y bucle acotado; tools read-only owner-scoped `get_monthly_summary(period?)`, `get_categories()`, `get_accounts()`, `get_budgets(period?)`, `list_movements(period?, limit?)`; `create_movement` solo propone acción pendiente persistida (`assistant_pending_actions`) y `POST /assistant/actions/{id}/confirm` exige petición separada autenticada, revalida dominio/ownership y consume la acción una sola vez de forma atómica; errores 503/504/502/404/409/410; E2E HTTP real completo con LLM local verificado (5 tools read-only, propuesta/confirmación/replay/expiración/revalidación) y tests mockeados | `ai/llm_client.py`, `ai/tools.py`, `services/assistant_service.py`, `api/assistant.py`, `models/assistant_pending_action.py`, `tests/test_assistant.py` |
| BE-ACC-01 | ✅ | B5 cerrada: cuentas owner-scoped, backfill de Efectivo, asociación compuesta con movimientos, endpoints list/create, selector/alta en UI; suites automatizadas y recorrido integrado confirmados | `models/account.py`, `a12f54bc8901_*`, `api/accounts.py`, `services/account_service.py`, frontend `/movements` |
| BE-DOC-01 | ✅ | ADR-0001 y ADR-0002 aceptados | `docs/decisions/` |

### Infraestructura / documentación

| ID | Estado | Ítem | Evidencia |
|---|---|---|---|
| OPS-01 | ✅ | `docker-compose.yml` con PostgreSQL 18 en host `5433` | `docker-compose.yml` |
| OPS-02 | ✅ | `.gitignore` excluye `.env`, `.venv`, `node_modules`, etc. | `.gitignore` |
| DOC-01 | ✅ | `README.md`, `AGENTS.md`, `docs/architecture.md` | raíz / `docs/` |

### Frontend / IA

| ID | Estado | Ítem |
|---|---|---|
| FE-00 | ✅ | Scaffold Next.js App Router + TypeScript, Tailwind, ESLint y Vitest/RTL; home mínima accesible (`frontend/`, ADR-0003). |
| FE-01 | ✅ | Stack frontend decidido y registrado en [ADR-0003](decisions/0003-frontend-stack.md). |
| FE-03 | ✅ | Cliente API server-only tipado, login/logout BFF con cookie `httpOnly`, ruta privada con perfil, `proxy.ts` y 401/403 distintos (F1, ADR-0004). Evidencia: `frontend/src/lib/`, `frontend/src/app/api/session/`, `frontend/src/proxy.ts`. |
| FE-04 | ✅ | Shell privado accesible (skip link, `header`/`nav`/`main`, `aria-current`) y sistema de diseño base propio sobre Tailwind: `Page`, `Button`, `TextField` y estados `Loading`/`Empty`/`Error` (F2, ADR-0005). Evidencia: `frontend/src/components/`, `frontend/src/app/(app)/`. |
| FE-05 | ✅ | Categorías (F3): `/categories` server-rendered con listar/crear/renombrar/borrar vía Route Handlers same-origin, validación de UX (trim, 1–100), confirmación de borrado en dos pasos y errores 401/403/404/409 duplicado/409 en uso/422/red distintos. Evidencia: `frontend/src/app/(app)/categories/`, `frontend/src/app/api/categories/`, `frontend/src/lib/api/`. Verificado E2E contra backend real el 2026-12-14. |
| FE-06 | ✅ | Movimientos (F4): `/movements` server-rendered con listar/crear/editar/borrar lógico vía Route Handlers same-origin, formulario validado (tipo, categoría, monto decimal string, fecha, descripción), confirmación de borrado en dos pasos, filtros (desde el 2026-12-24 en el backend, ver FE-18) y estados de carga/vacío/sin resultados/error. Evidencia: `frontend/src/app/(app)/movements/`, `frontend/src/app/api/movements/`, `frontend/src/lib/api/`. Verificado E2E contra backend real el 2026-12-14. |
| FE-18 | ✅ | Movimientos por mes (ADR-0011 fase 3, 2026-12-24): `GET /movements/` filtra por fechas, tipo, categoría y cuenta; `/movements` muestra un mes, guarda mes y filtros en la URL y marca los recurrentes. Backend 213 pruebas y Ruff; frontend 365 pruebas, lint, `tsc` y build. Recorrido con Playwright contra backend real y base desechable (2026-12-24): mes, filtros, rango, parámetros inválidos, alta, edición, borrado, 375 px sin desborde; también el bloqueo de inicio de sesión. |
| FE-19 | ✅ | Inicio y Presupuestos (ADR-0011 fase 4, 2026-12-24): `GET /budgets/` acepta `period` opcional (`YYYY-MM`, inválido → 422) y `get_budgets` del asistente usa ese filtro; Inicio muestra los saldos actuales por cuenta, sin total y con su error aislado, y un enlace para registrar un movimiento; `/budgets` muestra un mes, guardado en la URL, y al guardar en otro mes pasa a él. Backend 214 pruebas y Ruff; frontend 370 pruebas, lint, `tsc` y build. Recorrido con Playwright contra backend real y base desechable (2026-12-24): saldos iguales a los de la API en dos meses, fallo real de cuentas con resumen y presupuestos visibles, cambio de mes, parámetros inválidos, alta, duplicado, edición, cambio de mes al editar, borrado, español e inglés, y 320 y 375 px sin desborde. La herramienta del asistente se probó con pytest, no con el modelo local. |
| FE-20 | ✅ | Aviso de recurrentes vencidos (ADR-0011 fase 5, 2026-12-24): `GET /recurring-movements/due` devuelve `due_count` sin escribir y comparte el cálculo de fechas con la generación; Inicio avisa cuántos hay y enlaza a `/recurring-movements`, no muestra nada si no hay, y aísla su error. Backend 215 pruebas y Ruff; frontend 374 pruebas, lint, `tsc` y build. Recorrido con Playwright contra backend real y base desechable (2026-12-24): alta, edición, desactivación y generación de plantillas, con el aviso igual a lo generado (3 y 3); consulta repetida sin escribir; fallo real solo de esta consulta con saldos y resumen visibles; español e inglés; 320, 375 y 1280 px sin desborde. |
| FE-07 | ✅ | Dashboard mensual (F5, ADR-0006): `/` consulta el resumen del mes seleccionado y el anterior desde `GET /movements/summary`; presenta balance neto, ingresos, gastos y categorías, permite navegar por mes; mantiene auth/errores/empty state y formato COP exacto. Evidencia: `frontend/src/app/(app)/page.tsx`, `frontend/src/lib/api/client.ts`. Lint/build/tests pasan (6 tests en `page.test.tsx`); validación E2E visual confirmada por el usuario. |
| FE-08 | ✅ | Endurecimiento (F7): auditoría a11y documentada (`docs/a11y-audit.md`) con `lang="es"` en el dashboard (reemplazado por FE-13); frontera de error `(app)/error.tsx` y `not-found.tsx`; headers de seguridad y CSP base en `next.config.ts`; mapeo consistente de errores de cuenta; CI frontend (lint/test/build, Node 20); `.nvmrc`/`engines`; tests de flujos críticos (`proxy.test.ts`, `categories/page.test.tsx`, `movements/page.test.tsx`, `error.test.tsx`). Evidencia: `frontend/`, `.github/workflows/ci.yml`. |
| FE-09 | ✅ | Cuentas y transferencias (B5.1, ADR-0008): `/accounts` lista cuentas con `opening_balance`/`balance` exactos, crea con saldo inicial opcional, renombra/edita saldo, borra con confirmación en dos pasos y muestra historial mensual desde `by_period`; `/movements` añade `Transferencia`/`transfer` con cuentas origen/destino distintas sin categoría, edita transferencias sin cambiar tipo y muestra `origen → destino`; Route Handlers `POST /api/accounts`, `PATCH`/`DELETE /api/accounts/[id]` y `parseMovementInput` con validación de UUIDs, Origin, 401/403/404/409/422/timeout/red y sin filtrar token. Tests RTL/Route Handlers y E2E en Chrome headless contra backend real el 2026-12-18. Evidencia: `frontend/src/app/(app)/accounts/`, `frontend/src/app/api/accounts/`, `frontend/src/lib/api/account-route.ts`, `frontend/src/app/(app)/movements/`. |
| FE-10 | ✅ | Presupuestos (B6/ADR-0009): `/budgets` lista/crea/edita/borra presupuestos mensuales owner-scoped vía Route Handlers same-origin, muestra `spent`/`remaining`/`amount`/`currency` derivados del backend sin recalcular, valida mes/`monto` decimal exacto localmente, confirma borrado en dos pasos y distingue 409 duplicado, 404, 403, 401, 422, timeout y red. `/` muestra los presupuestos del mes seleccionado con valores del backend y aísla el error de carga del resumen. Evidencia: `frontend/src/app/(app)/budgets/`, `frontend/src/app/(app)/page.tsx`, `frontend/src/app/api/budgets/`, `frontend/src/lib/api/budget-route.ts`. 247 tests, lint y build en verde (2026-12-22); recorrido en navegador el 2026-12-24 (FE-19). |
| FE-11 | ✅ | Movimientos recurrentes (B6/ADR-0009): `/recurring-movements` lista/crea/edita plantillas mensuales income/expense y las desactiva con confirmación en dos pasos; `type` y `start_date` son inmutables en edición (PATCH los omite), descripción/fin opcionales envían null, montos son strings exactos y fechas `YYYY-MM-DD`; acción explícita “Generar movimientos pendientes” llama `POST /api/recurring-movements/generate` y anuncia `generated_count`. Evidencia: `frontend/src/app/(app)/recurring-movements/`, `frontend/src/app/api/recurring-movements/`, `frontend/src/lib/api/recurring-route.ts`. 247 tests, lint y build en verde (2026-12-22); recorrido en navegador el 2026-12-24 (FE-20). |
| FE-12 | ✅ | Sistema de diseño ([ADR-0012](decisions/0012-design-system.md), aceptado el 2026-12-23): dirección monocroma, tokens claro/oscuro, selector Sistema/Claro/Oscuro con cookie `ma_theme`, menú lateral en escritorio, fuente local, primitivas y pantallas actualizadas, `Money`/`MovementIcon`/`BudgetProgress` y componentes presentacionales del asistente en `chat.tsx`, sin ruta ni llamadas (F6 pendiente). 260 tests, lint y build en verde; revisado en Chrome con API simulada a 375 y 1280 px. El propietario lo revisó en el navegador y lo aceptó; incluye sombras suaves, animaciones de entrada y una prueba de colores fuera de los tokens. Guía: [design-system.md](design-system.md). |
| FE-13 | ✅ | Interfaz bilingüe ([enmienda de ADR-0011](decisions/0011-frontend-information-architecture.md), 2026-12-23): español por defecto e inglés, con textos en `frontend/src/lib/i18n/es.ts` y `en.ts` (mismas claves, exigidas por TypeScript), `LanguageSelector` en el menú y en el inicio de sesión, cookie `ma_locale` leída por el servidor, `<html lang>` y fechas según el idioma. El destino raíz se llama Inicio/Home; el orden y la subnavegación se completaron en FE-14. 266 tests, lint y build en verde; revisado en Chrome con API simulada a 320, 375 y 1280 px. El resumen en español que redacta el backend se resolvió en F6: el frontend arma el suyo (FE-15). |
| FE-14 | ✅ | Navegación de la fase 1 de [ADR-0011](decisions/0011-frontend-information-architecture.md) (2026-12-23), con lo que la fase queda completa: orden Inicio, Movimientos, Presupuestos y Cuentas, y subnavegación con Movimientos, Recurrentes y Categorías en esas tres pantallas (`components/app-nav.tsx`). Una sola página con `aria-current="page"`; la sección activa usa `aria-current="true"`. El formulario de movimientos empieza en "Gasto" (decisión 5). Las rutas no cambian; el destino Asistente lo entregó F6 (FE-15). Además se corrigió un defecto en Presupuestos y Recurrentes: pulsar eliminar o desactivar durante una edición dejaba los datos en un formulario "nuevo" y permitía crear un duplicado; ahora la edición sigue abierta. 273 tests, lint y build en verde; revisado en Chrome con API simulada, en ambos idiomas y temas, a 320, 375, 768, 1024 y 1280 px, sin desplazamiento horizontal. |
| AI-00 | ✅ | Asistente backend (B7/ADR-0010): runtime OpenAI-compatible local, `POST /assistant/chat` autenticado, tools read-only y confirmación persistida/single-use de `create_movement`; su UI es FE-15. |
| FE-15 | ✅ | F6, pantalla del asistente (2026-12-23): `/assistant` y destino Asistente en el menú; Route Handlers `POST /api/assistant/chat` y `POST /api/assistant/actions/[id]/confirm` con `Origin`, cookie, validación y códigos 404/409/410/422/502/503/504; historial reenviado recortado a 40 mensajes de 4.000 caracteres; reintento de confirmación incierta (409 = ya registrada); tarjeta armada en el frontend con todos los datos en el idioma elegido, sin confirmar lo que no se puede nombrar o reconocer; salida del modelo sin HTML ejecutable (formato en FE-16). Evidencia: `frontend/src/app/(app)/assistant/`, `frontend/src/app/api/assistant/`, `frontend/src/lib/assistant.ts`, `frontend/src/lib/api/assistant-route.ts`. |
| FE-16 | ✅ | Ajustes del asistente (2026-12-23): las respuestas muestran Markdown, incluidas tablas, con `react-markdown` y `remark-gfm` y sin HTML, enlaces ni imágenes; en `/assistant` el título y el cuadro de escritura quedan fijos y solo se desplazan los mensajes (en ventanas de menos de 36rem de alto se desplaza toda la página). Evidencia: `frontend/src/components/markdown.tsx`, `frontend/src/components/page.tsx`. |
| FE-17 | ✅ | Pantalla `/password` ([ADR-0013](decisions/0013-password-change-and-admin-protection.md), 2026-12-24): enlace junto a "Salir", fuera de la navegación principal; `POST /api/password` valida `Origin` y reemplaza la cookie sin devolver el token; textos en español e inglés. La cabecera oculta el nombre de la marca por debajo de 520 px y sus controles pueden pasar a una segunda línea. Evidencia: `app/(app)/password/`, `app/api/password/`. |

## 2. Defectos e incongruencias

Resueltos en B0 (2026-12-11) y verificados por tester independiente (incluida una BD PostgreSQL desechable):

| ID | Estado | Hallazgo original | Resolución | Ubicación |
|---|---|---|---|---|
| SEC-01 | ✅ | `GET /users/` sin autenticación. | Admin-only con `require_role(ADMIN)`. | `api/users.py` |
| SEC-02 | ✅ | `DELETE /users/{id}` sin auth ni rol y con borrado físico. | Admin-only, `UUID` validado y desactivación lógica (ADR-0001). | `api/users.py`, `services/user_service.py` |
| SEC-03 | ✅ | Login devolvía HTTP 200 con `status: 401` en el cuerpo. | HTTP 401 real; éxito devuelve `TokenResponse`. | `api/auth.py`, `schemas/auth.py` |
| SEC-04 | ✅ | `JWT_ALGORITHM` ignorado; HS256 fijo. | Firma y verificación usan el setting, con allowlist HS256/384/512. | `core/security.py`, `core/config.py` |
| SEC-05 | ✅ | Engine con `echo=True` fijo. | `DB_ECHO` por entorno, default `false`. | `core/database.py` |
| SEC-06 | ✅ | Sin CORS ni manejo central de excepciones. | CORS restringido por settings y handler central (p. ej. email duplicado → 409). | `main.py` |
| OPS-03 | ✅ | Sin forma de crear el primer admin. | CLI idempotente `python -m backend.cli.bootstrap_admin`; sin ruta HTTP. | `cli/bootstrap_admin.py` |
| DOM-01 | ✅ | `delete_user` borraba físicamente. | Desactiva (`active=false`) y preserva historial. | `services/user_service.py` |
| DOC-02 | ✅ | Docs afirmaban desactivación admin-only no implementada. | Documentación sincronizada con el código. | `README.md`, `docs/` |

## 3. Pendientes (backlog)

### 3.1 Seguridad y autenticación — backend

| ID | Estado | Tarea |
|---|---|---|
| BE-ADM-01 | ✅ | Contraseñas y protección del admin ([ADR-0013](decisions/0013-password-change-and-admin-protection.md), 2026-12-24): `POST /users/me/password`, reglas de 8 a 128 caracteres, claim `ver` contra `users.token_version` para cerrar las demás sesiones, 409 al desactivar al último admin activo (filas bloqueadas) y `python -m backend.cli.reset_password`. Resuelve KI-BE-003 y KI-BE-009. Evidencia: `services/user_service.py`, `api/users.py`, `api/dependencies.py`, `cli/reset_password.py`, `tests/test_password_change_db.py`. Sin pantalla "Usuarios". |
| BE-AUTH-04 | ✅ | Proteger `GET /users/` (admin-only). |
| BE-AUTH-05 | ✅ | `DELETE /users/{id}` como desactivación admin-only (ADR-0001). |
| BE-AUTH-06 | ✅ | `POST /auth/login`: HTTP 401 real y `TokenResponse`. |
| BE-AUTH-07 | ✅ | `settings.jwt_algorithm` con allowlist al firmar y decodificar. |
| BE-AUTH-08 | ✅ | Validación de contraseñas nuevas (de 8 a 128, no solo espacios) en `UserCreate` y `PasswordChange`; no afecta al inicio de sesión. |
| BE-AUTH-09 | ✅ | Bootstrap seguro del primer admin por CLI, sin HTTP. |
| BE-AUTH-10 | ✅ | Token reducido a `sub`+`ver`+`exp`; el rol se resuelve desde BD. |
| BE-AUTH-11 | ✅ | CORS restringido y handler central de excepciones. |
| BE-AUTH-12 | ✅ | `echo` controlado por `DB_ECHO` (default `false`). |

### 3.2 Dominio financiero — backend

| ID | Estado | Tarea |
|---|---|---|
| BE-DOM-03 | ✅ | Servicios de categorías con filtro por `user_id` (crear/listar/editar/borrar). Evidencia: `services/category_service.py`; tests de ownership en `tests/test_categories_db.py`. |
| BE-DOM-04 | ✅ | Servicios de movimientos con filtro por `user_id`, validaciones de `amount>0`, `occurred_at`, `currency`. Evidencia: `services/movement_service.py`; tests en `tests/test_movements_db.py`. |
| BE-DOM-05 | ✅ | Invariante: `movement.category_id` debe pertenecer al mismo usuario (ADR-0001); categoría ajena/inexistente → 422 idéntico. Evidencia: `services/movement_service.py`, `main.py`. |
| BE-DOM-06 | ✅ | Rutas REST de categorías (`api/categories.py`) y movimientos (`api/movements.py`) implementadas y scoped al actor. |
| BE-DOM-07 | ✅ | Lecturas excluyen `deleted_at IS NOT NULL`; `DELETE /movements/{id}` hace borrado lógico y nunca físico. |
| BE-DOM-08 | ✅ | Borrar categoría con cualquier movimiento (incluido soft-deleted) se rechaza con 409; FK `ON DELETE RESTRICT` aplicada por `57a9a9ae0a94` (ADR-0002). |
| BE-DOM-09 | ✅ | Redondeo `ROUND_HALF_UP` a 2 decimales en la frontera de servicio; rechazo de montos ≤ 0 o > `NUMERIC(14,2)`. |
| BE-DOM-10 | ✅ | Resúmenes/agregaciones scoped al actor: balance, por categoría y por mes (`GET /movements/summary`), filtro inclusivo `date_from`/`date_to`, excluye soft-deleted y serializa dinero como string. Evidencia: `services/movement_service.py`, `api/movements.py`, `tests/test_summaries_db.py`. |
| BE-DOM-11 | ✅ | B6 (ADR-0009): presupuestos mensuales explícitos por categoría con progreso derivado; categoría ajena/desconocida o período/monto inválido → 422, duplicado → 409, ajeno/inexistente → 404. Evidencia: `services/budget_service.py`, `api/budgets.py`, `tests/test_budgets_db.py`. |
| BE-DOM-12 | ✅ | B6 (ADR-0009): plantillas recurrentes mensuales income/expense con CRUD/desactivación y generación explícita idempotente; valida propiedad, fechas, monto y tipo (transfer → 422), bloquea borrado de categoría/cuenta con plantilla activa, y cubre concurrencia sin duplicados. Evidencia: `services/recurring_service.py`, `api/recurring_movements.py`, `tests/test_recurring_db.py`. |

### 3.3 Pruebas

| ID | Estado | Tarea |
|---|---|---|
| TEST-00 | ✅ | `backend/tests/` contiene tests focalizados de B0 (auth, JWT, CORS, password, usuarios); algunos no requieren BD. |
| TEST-01 | ✅ | Fixtures de BD aislada: BD de test dedicada, migraciones reales, `TRUNCATE` por test, engine/sesión async y cliente ASGI (`tests/conftest.py`). |
| TEST-02 | ✅ | Cubiertos login ok/fallido, usuario inactivo, token malformado/expirado, rol (USER/ADMIN), DELETE admin-only con desactivación, bootstrap, `/health`, preflight CORS y `DB_ECHO`. |
| TEST-03 | ✅ | Ownership cruzado cubierto para categorías (`tests/test_categories_db.py`) y movimientos (`tests/test_movements_db.py`): lecturas/edición/borrado ajenos → 404; admin scoped a sus filas. |
| TEST-04 | ✅ | Precisión/redondeo y agregaciones cubiertos: `ROUND_HALF_UP`, `NUMERIC(14,2)`, límites, serialización exacta y sumas sin error de float (`tests/test_summaries_db.py`). |
| TEST-05 | ✅ | Migración `upgrade head` + `downgrade base` en BD temporal única, con drop verificado en teardown. |
| TEST-06 | ✅ | Job `backend` en CI (2026-12-24): `uv sync --locked`, Ruff y pytest contra PostgreSQL 18 como servicio (`.github/workflows/ci.yml`). |

### 3.4 Frontend

| ID | Estado | Tarea |
|---|---|---|
| FE-01 | ✅ | Stack elegido y registrado en ADR-0003; scaffold Next.js App Router + TypeScript. |
| FE-02 | ✅ | Estrategia de auth/token decidida en ADR-0004: BFF con cookie `httpOnly` de sesión (1A), `SameSite=Lax` + chequeo de `Origin` (2B), logout borrando cookie con JWT stateless (3A). Implementada en F1. |
| FE-03 | ✅ | Cliente API tipado, manejo de 401/403 y estados de carga/error/vacío. Implementado en F1: cliente server-only, `POST`/`DELETE /api/session`, `/login`, ruta privada `/`, `proxy.ts` y error 403 explícito. |
| FE-04 | ✅ | Shell y sistema de diseño (F2, ADR-0005): layout `(app)` con navegación y logout, primitivas `Page`/`Button`/`TextField`, estados `Loading`/`Empty`/`Error`, `loading.tsx` de ruta, foco visible y responsive base. `/login` queda fuera del shell. |
| FE-05 | ✅ | Categorías (F3): `/categories` con listar/crear/renombrar/borrar contra el contrato real, validación local 1–100, confirmación de borrado, `router.refresh()` tras mutar y errores del backend diferenciados (409 duplicado vs 409 en uso, 401, 403, 404, 422, timeout/red). Cubierta por tests RTL y de Route Handlers y verificada E2E contra backend real el 2026-12-14. |
| FE-06 | ✅ | Movimientos (F4/B5): `/movements` con alta/edición/borrado lógico y asociación owner-scoped de cuenta; sección para listar/crear cuentas, selector de cuenta en alta/edición y cuenta visible en cada movimiento. Mantiene monto decimal string exacto, fechas, categorías, filtros, confirmación de borrado y errores diferenciados. Tests RTL/Route Handlers pasan y el usuario confirmó en portal local crear y cambiar la cuenta asociada el 2026-12-14. |

### 3.5 Cuentas (B5 y B5.1 cerradas)

| ID | Estado | Tarea |
|---|---|---|
| BE-ACC-01 | ✅ | B5 cerrada: Efectivo para usuarios nuevos/existentes, cuentas adicionales, endpoints owner-scoped y movimiento asociado. Migración/backfill, ownership, suite backend y recorrido del portal confirmados. Sin saldos iniciales, balances por cuenta ni transferencias propias. |
| BE-ACC-02 | ✅ | B5.1 (ADR-0008) cerrada: persistencia (migración `9b2e4d7a1c63`), `GET /accounts/` con `opening_balance` y `balance` derivado, `POST`/`PATCH`/`DELETE /accounts` con 404/409, `GET /accounts/{id}/balance-history` mensual derivado, transferencias entre cuentas propias validadas y excluidas explícitamente de resúmenes; UI `/accounts` con alta/edición/borrado/historial y opción Transferencia en `/movements` (FE-09). E2E en Chrome headless contra backend real con BD aislada/desechable el 2026-12-18. |

### 3.6 IA

| ID | Estado | Tarea |
|---|---|---|
| AI-01 | ✅ | Orquestación y runtime local definidos en ADR-0010: backend-only OpenAI-compatible, settings `AI_BASE_URL`/`AI_MODEL`/timeouts; runtime local Qwen 3.5 probado con chat, tool call y resultado de tool. |
| AI-02 | ✅ | Registro de tools tipadas con allowlist y esquema Pydantic (`extra="forbid"`), sin SQL arbitrario: read-only `get_monthly_summary`, `get_categories`, `get_accounts`, `get_budgets`, `list_movements` respaldadas por servicios owner-scoped; mutación `create_movement` solo como propuesta pendiente de confirmación. |
| AI-03 | ✅ | Fallos del modelo aislados (timeout por llamada o por turno completo, `AI_TURN_TIMEOUT_SECONDS` 120 s por defecto y máximo, →504 sin acción pendiente guardada (fase 2 de ADR-0011); no disponible→503, protocolo/argumentos inválidos→502/error de tool, bucle acotado); confirmación persistida de mutaciones con TTL, vínculo al owner, consumo único y atómico, replay→409, expirada→410, ajena/inexistente→404 y revalidación de dominio con rollback (422); sin escritura parcial si el chat falla. |
| AI-04 | ✅ | Límite de temas (ADR-0010, 2026-12-23): lo ajeno a las finanzas se rechaza con `reject_out_of_scope` y el backend responde un texto fijo en español o inglés. Depende de que el modelo use la señal; no es una garantía. |

## 4. Qué hay que probar / validar (checklist)

Marca cada uno solo cuando se haya ejecutado de verdad.

- [ ] 🔎 `docker compose up -d postgres` levanta Postgres en `5433`.
- [x] 🔎 `uv run alembic upgrade head` aplica las 9 migraciones sobre BD limpia (verificado en BD temporales/desechables).
- [x] 🔎 Migración `57a9a9ae0a94` deja `movements.category_id` con `confdeltype = 'r'` (RESTRICT) y su downgrade restaura la FK original; cubierto por la suite.
- [x] 🔎 `uv run alembic downgrade base` revierte sin errores en BD temporal (TEST-05).
- [ ] 🔎 La migración `798da5c8dae3` falla con mensaje claro si categories/movements tienen filas.
- [ ] 🔎 Arranque del API y `/health` responde 200.
- [x] 🔎 Login con credenciales válidas devuelve token usable en `/users/me`.
- [x] 🔎 Login inválido devuelve HTTP 401 real.
- [x] 🔎 Token expirado/malformado/inactivo devuelve 401 exacto.
- [x] 🔎 `GET /users/` y `DELETE /users/{id}` exigen auth/rol.
- [x] 🔎 `DELETE /users/{id}` desactiva (`active=false`) y preserva historial.
- [x] 🔎 Categorías y movimientos: un usuario no puede leer, editar ni borrar los de otro (404); admin scoped a sus propias filas.
- [x] 🔎 `amount` con más de 2 decimales se redondea `ROUND_HALF_UP` y persiste como `NUMERIC(14,2)`; montos ≤ 0 o fuera de rango → 422.
- [x] 🔎 Movimientos soft-deleted no aparecen en listados ni en agregaciones; `GET`/`PATCH`/`DELETE` posteriores → 404 y la fila se conserva con `deleted_at`.
- [x] 🔎 `GET /movements/summary` devuelve balance, total por categoría y por mes, scoped al actor, con dinero exacto como string y filtro de fechas inclusivo; soft-deleted excluidos; rango invertido → 422.
- [x] 🔎 B5.1: `GET /accounts/` expone `opening_balance`/`balance` exactos derivados de movimientos activos; `PATCH` renombra/edita saldo inicial (404 ajeno/inexistente, 409 duplicado, 422 nulos/rango); `DELETE` 409 para Efectivo y cuentas con movimientos activos o soft-deleted; rutas owner-scoped (401 sin token).
- [x] 🔎 B5.1: `GET /accounts/{id}/balance-history` agrupa por `YYYY-MM`, excluye soft-deleted, respeta `date_from`/`date_to` y devuelve 404 idéntico ajeno/inexistente.
- [x] 🔎 B5.1: transferencias de una fila validan cuentas propias distintas y sin categoría; excluidas de `GET /movements/summary`; soft-delete revierte saldos; type no cambia hacia/desde transfer.
- [x] 🔎 B5.1: `uv run ruff check .` y `uv run pytest -q` pasan (113 tests); migración `9b2e4d7a1c63` cubierta upgrade/downgrade/constraints.
- [x] 🔎 B5.1 frontend: `npm run lint`, `npm test` (173 tests) y `npm run build` pasan; el build expone `/accounts`, `POST /api/accounts` y `PATCH`/`DELETE /api/accounts/[id]`; tests RTL/Route Handlers cubren cuentas, historial mensual, 409 por defecto/en uso, transferencias, validaciones locales, errores 401/403/404/409/422/red y exclusión de transferencias del dashboard (2026-12-17).
- [x] 🔎 B5.1 E2E en Chrome headless contra backend real con BD aislada/desechable migrada a `9b2e4d7a1c63` (2026-12-18): login, `/accounts` (alta con saldo inicial, renombrado, edición de saldo, historial mensual, borrado cancelado/confirmado, 409 de cuenta por defecto y con movimientos), `/movements` (transferencia entre cuentas propias, edición sin cambiar tipo, listado origen → destino) y dashboard con totales sin alterar por transferencias. La BD desechable se creó, migró y eliminó; la BD local de desarrollo no se tocó.
- [x] 🔎 B6: `GET/POST/PATCH/DELETE /budgets` derivan `spent`/`remaining` solo de gastos activos de la categoría/mes; excluyen ingresos, transferencias, otros meses/categorías y soft-deleted; `remaining` puede ser negativo; unicidad por owner/categoría/período → 409; categoría ajena/desconocida o período/monto inválido → 422; categoría con presupuesto y sin movimientos se borra en cascada; aislamiento entre owners y auth 401 cubiertos.
- [x] 🔎 B6: `/recurring-movements` CRUD/desactivación owner-scoped valida income/expense (transfer → 422), montos/descripción/fechas, propiedad de categoría/cuenta, inmutabilidad de `start_date`/`type`, nulos explícitos → 422 y 404 para ajenos/desactivados; plantilla activa bloquea borrado de categoría/cuenta (409) y desactivar una plantilla sin movimientos generados libera el borrado.
- [x] 🔎 B6: `POST /recurring-movements/generate` materializa ocurrencias mensuales con día ajustado a fin de mes (incluido bisiesto), respeta `end_date` y nunca genera fechas futuras (`min(end_date, today)`), guarda `recurring_movement_id`/`scheduled_occurrence_date`, no recrea ocurrencias editadas ni soft-deleted, no duplica en llamadas repetidas ni concurrentes, y está scoped al owner.
- [x] 🔎 B6: migración `c4a8e2f19b70` cubierta en `tests/test_migrations.py` con upgrade desde `9b2e4d7a1c63`, preservación de movimientos legacy, constraints/unique/FKs propietarias, cascada de budgets, RESTRICT de plantilla referenciada, downgrade bloqueado con datos y downgrade limpio sin datos.
- [x] 🔎 B6: `uv run ruff check .` y `uv run pytest -q` pasan (130 tests); sin cambios backend en la fase frontend posterior.
- [x] 🔎 B6 frontend (2026-12-22): `npm run lint`, `npm test` (247 tests) y `npm run build` pasan; el build expone `/budgets`, `/recurring-movements`, `POST /api/budgets`, `PATCH`/`DELETE /api/budgets/[id]`, `POST /api/recurring-movements`, `PATCH`/`DELETE /api/recurring-movements/[id]` y `POST /api/recurring-movements/generate`. Tests RTL/Route Handlers cubren validación local, montos string exactos, confirmaciones en dos pasos, `spent`/`remaining` derivados del backend, inmutabilidad de `type`/`start_date`, generación explícita con conteo, panel de presupuestos del mes en `/` con error aislado y mapeo de 401/403/404/409/422/timeout/red sin filtrar token.
- [x] 🔎 F6: probada por el propietario en el navegador (2026-12-23); pidió formato en las respuestas, desplazamiento solo de los mensajes y límite de temas.
- [x] 🔎 Límite de temas (2026-12-23), primer paso del modelo Qwen 3.5 local, 3 repeticiones por caso: 30 de 30 peticiones ajenas rechazadas y 36 de 36 válidas atendidas.
- [x] 🔎 ADR-0013 (2026-12-24): `uv run pytest` (208 tests), `uv run ruff check .`, `npm test` (363 tests), `npm run lint`, `npx tsc --noEmit` y `npm run build` en verde. Migración `f3a7c1e85d29` con upgrade, downgrade y `alembic check` sin diferencias en base desechable. Contra `uvicorn` real: 40 pares de desactivaciones simultáneas de dos admins dejaron siempre uno activo (200 y 409), y de 5 cambios de contraseña simultáneos solo se aplicó uno.
- [x] 🔎 ADR-0013 en Chrome headless con `next start` y backend real (2026-12-24): dos sesiones de la misma persona; contraseña actual incorrecta sin perder la sesión; cambio solo con teclado; cookie reemplazada y token ausente de la respuesta y de la página; la otra sesión termina en `/login`; `Origin` ajeno, `null` o ausente → 403; token sin `ver` válido hasta el primer cambio; español e inglés; sin desplazamiento horizontal de 320 a 1280 px. `reset_password` se probó escribiendo en una consola real de Windows: reactivó al único admin, no mostró la contraseña y cerró sus sesiones. El clúster de PostgreSQL desechable se eliminó; la base de desarrollo no se tocó.
- [x] 🔎 B6 frontend en navegador contra backend real y base desechable (2026-12-24): presupuestos (FE-19); crear, editar y desactivar recurrentes y generar ocurrencias vencidas (FE-20).
- [x] 🔎 B7 rebanada read-only backend (2026-12-22): settings de runtime opcionales en `core/config.py`, `POST /assistant/chat` exige auth y solo acepta mensajes user/assistant terminando en user; tool `get_monthly_summary` valida `YYYY-MM` con `extra="forbid"`, usa el mes del servidor si falta y devuelve dinero exacto como string solo del owner autenticado; tool desconocida/argumentos inválidos se devuelven al modelo sin ejecutar; bucle acotado; timeout→504, no configurado/no disponible→503, respuesta o bucle inválido→502; `httpx` mockeado en tests.
- [x] 🔎 B7 smoke manual (2026-12-22): `llm_client.create_chat_completion` contra el runtime local `AtomicChat/qwen35-9b-Q6_K` devolvió `tool_calls` válidos de `get_monthly_summary` con `{"period":"2026-12"}` usando el prompt de sistema y el esquema de tool reales.
- [x] 🔎 B7 E2E HTTP real de la rebanada read-only (2026-12-22): backend uvicorn + PostgreSQL aislada/desechable migrada a head + runtime local `AtomicChat/qwen35-9b-Q6_K`; `POST /assistant/chat` sin auth → 401; con auth y datos de dos owners, la respuesta 200 para `2026-12` citó exactamente `total_income=1234.56`, `total_expense=234.56` y `balance=1000.00`, no incluyó los `9999.99` del otro owner y no cambió el número de movimientos. La BD desechable se eliminó después; la BD de desarrollo no se tocó.
- [x] 🔎 B7 completo backend (2026-12-22): tools read-only owner-scoped `get_categories`/`get_accounts`/`get_budgets`/`list_movements` con dinero exacto como string; `create_movement` valida argumentos (monto string exacto, sin extras/ajenos) y solo crea una acción pendiente sin escribir movimientos; confirmación autenticada separada revalida dominio en transacción, consumo único, replay→409, expirada→410, ajena/inexistente→404, fallo de dominio→422 con rollback y acción aún no consumida; propuesta no persiste si el chat falla; una sola acción pendiente por turno.
- [x] 🔎 B7 migración `e5b1d9c3a742`: tabla `assistant_pending_actions` con FK a `users`, CHECK de `arguments` JSONB objeto e índice; upgrade/downgrade con guarda de pendientes cubierto en `tests/test_migrations.py`.
- [x] 🔎 Fase 2 de ADR-0011, tiempos del asistente (2026-12-23): turno que excede el límite (modelo lento o consulta cancelada a medias, con la acción ya propuesta) → 504 sin acción guardada; las demás llamadas del frontend siguen en 10 s. `uv run pytest` (165 tests) y `uv run ruff check .` limpios; `npm test` (274 tests), `npm run lint` y `npm run build` en verde. Sin recorrido con el modelo local real.
- [x] 🔎 F6 (2026-12-23): `npm test` (332 tests), `npm run lint` y `npm run build` en verde; Pruebas de recorte del historial, reintento tras confirmación incierta, códigos de error y acciones que no se pueden confirmar. Recorrido en Chrome headless con `next start`, API, runtime local `AtomicChat/qwen35-9b-Q6_K` y BD desechable `personal_manager_f6_e2e` (eliminada al terminar; la de desarrollo no se tocó): consultas de saldos, presupuestos y gastos; propuestas sin escritura; confirmación (204); respuesta de confirmación descartada y reintento con 409 y un solo movimiento; 404, 410, 422 y 503 con reintento; español e inglés, ambos temas; sin desplazamiento horizontal a 320 y 375 px. El recorrido detectó montos mal interpretados por el modelo, corregidos el mismo día ([KI-BE-010](known-issues.md)). El 502 y el 504 solo están probados de forma automática.
- [x] 🔎 KI-BE-010 (2026-12-23): formato de montos en el prompt, el esquema y el error de `create_movement`, y guarda determinista que rechaza montos con ceros perdidos sin convertirlos. `uv run pytest` (182 tests; 10 de los casos nuevos fallan sin el arreglo) y `uv run ruff check .` limpios. Con el modelo local real y una BD desechable, eliminada al terminar: 49 intentos, 45 correctos, 4 sin propuesta y 0 erróneos.
- [x] 🔎 B7 E2E HTTP real completo con runtime local Qwen 3.5 (2026-12-22): backend + proxy de trazabilidad + BD aislada/desechable migrada a head; 16 peticiones reales al modelo; 401 sin auth; `get_monthly_summary` (`1234.56`/`234.56`/`1000.00`), `get_categories`, `get_accounts` (`1000.00`), `get_budgets` (`500.00`/`234.56`/`265.44`) y `list_movements` owner-scoped con dinero exacto y sin datos del otro owner; `create_movement` propuso acción pendiente sin escribir; confirmación ajena→404; confirmación propia→200 con un único movimiento `45.75`; replay→409 sin duplicado; expirada→410 sin escritura; revalidación de dominio tras borrar categoría→422 con rollback y acción sin consumir; BD desechable eliminada y BD de desarrollo intacta.
- [x] 🔎 No se puede borrar una categoría con movimientos activos ni soft-deleted (409; FK RESTRICT).
- [x] 🔎 No se filtra `password_hash` en las respuestas verificadas.
- [x] 🔎 `ruff check .` pasa sin errores.
- [x] 🔎 `backend/tests`: `uv run pytest -q` pasa (163 tests, BD de test aislada); `uv run ruff check .` limpio (2026-12-22, incluye tests del asistente B7 completo).
- [x] 🔎 `frontend/`: `npm run lint`, `npm test` y `npm run build` pasan (F1: 17 tests, build con `/` dinámica, `/login` estática y `proxy`).
- [x] 🔎 F1: `POST /api/session` rechaza `Origin` ausente/ajeno con 403 y setea cookie `httpOnly`/`SameSite=Lax`/sin `maxAge`; la respuesta no contiene el token.
- [x] 🔎 F1: `DELETE /api/session` borra la cookie; `/` sin cookie redirige a `/login` vía `proxy.ts`.
- [x] 🔎 F1: 401 del backend en la ruta privada limpia la cookie (`/api/session/expired`) y vuelve a `/login`; 403 muestra error explícito, no un vacío.
- [x] 🔎 F1 manual end-to-end contra backend real con credenciales válidas (login → perfil → logout) en navegador — verificado 2026-12-14 con un usuario de prueba local (login OK, perfil OK, logout OK).
- [x] 🔎 F2: `/` (con cookie de sesión, backend caído → estado de error) y `/login` renderizan un solo `h1`, un `main` (`#main-content` en el shell), `header`, `nav` con `aria-label="Main"` y enlace skip-to-content; verificado en Chrome headless 2026-12-14.
- [x] 🔎 F2: Tab recorre skip link → marca → navegación → logout, y cada elemento enfocado muestra outline sólido de 2px (Chrome headless, 2026-12-14).
- [x] 🔎 F2: `/` y `/login` no tienen overflow horizontal a 375px de ancho; el formulario de login conserva sus labels asociados (Chrome headless, 2026-12-14).
- [x] 🔎 F2: `frontend/`: `npm run lint`, `npm test` (29 tests) y `npm run build` en verde (2026-12-14).
- [x] 🔎 F3: `frontend/`: `npm run lint`, `npm test` (62 tests) y `npm run build` en verde; el build expone `/categories`, `POST /api/categories` y `PATCH`/`DELETE /api/categories/[id]` como rutas dinámicas (2026-12-14).
- [x] 🔎 F3: tests RTL cubren validación local (nombre vacío y >100), creación con trim, renombrado, confirmación y cancelación de borrado, y mapeo de 401, 403, 409 duplicado, 409 en uso y fallo de red.
- [x] 🔎 F3: tests de Route Handlers cubren `Origin` ausente/ajeno, cuerpo inválido, id malformado, falta de cookie de sesión, éxito de alta/edición/borrado y traducción de 401/404/409/red; la respuesta nunca contiene el token.
- [x] 🔎 F3 manual E2E contra backend real en Chrome headless (2026-12-14): login, `/categories` con `aria-current`, crear, 409 por nombre duplicado, renombrar (campo de edición enfocado), confirmar y borrar, 401 forzado con cookie falsa → `/api/session/expired` → `/login` y cookie borrada; Tab con outline de 2px; 375px sin overflow; el usuario de prueba quedó sin categorías de prueba.
- [x] 🔎 F3: 409 "categoría en uso" contra backend real: intento de borrar `E2E F4 Food` (con dos movimientos soft-deleted) muestra el error de categoría en uso y conserva la categoría (Chrome headless, 2026-12-14).
- [x] 🔎 F4: `frontend/`: `npm run lint`, `npm test` (102 tests) y `npm run build` en verde; el build expone `/movements`, `POST /api/movements` y `PATCH`/`DELETE /api/movements/[id]` como rutas dinámicas (2026-12-14).
- [x] 🔎 F4: tests RTL cubren validación local de monto (vacío, cero, negativo, más de 2 decimales, formato inválido), fecha y descripción larga; alta con monto string exacto; edición con foco en el primer campo; cancelar; confirmación/cancelación y ejecución del borrado; filtros por fecha inclusiva, categoría y tipo; distinción entre lista vacía y filtro sin resultados con "Clear filters"; estado sin categorías con enlace a `/categories`; y errores 401/403/404/422/red.
- [x] 🔎 F4: tests de Route Handlers cubren `Origin` ausente/ajeno, cuerpo inválido (tipo, UUID de categoría, monto número/cero/negativo/3 decimales, fecha, descripción), id de ruta malformado, falta de cookie, éxito con string exacto y traducción de 401/403/404/422/red/timeout; la respuesta nunca contiene el token.
- [x] 🔎 F4 manual E2E contra backend real en Chrome headless (2026-12-14): login, `/movements` sin categorías con enlace a `/categories` y `aria-current`, creación de dos categorías, alta de gasto/ingreso con montos string exactos (`12.50`, `1000.00`), rechazo local de 3 decimales sin crear fila, edición con foco en el primer campo y monto `99.99`, filtros de tipo/categoría/fecha inclusiva, estado "sin resultados" con "Clear filters", confirmación y cancelación de borrado, borrado lógico de ambos movimientos, 422 de fecha/categoría, 404 de movimiento inexistente/id malformado, 401 forzado con cookie falsa → `/api/session/expired` → `/login` y cookie borrada, outline de 2px por teclado y 375px sin overflow. Datos de prueba locales: categoría `E2E F4 Food` con dos movimientos soft-deleted (la FK `RESTRICT` impide borrar la categoría); no se limpiaron por la regla de no tocar la BD.
- [x] 🔎 F5: `frontend/`: `npm run lint` y `npm run build` en verde; TypeScript incluido en build y `/` aparece como ruta dinámica (2026-12-14).
- [x] 🔎 F5 manual E2E visual confirmada por el usuario en navegador local (2026-12-14), usando una base aislada con datos sintéticos: login; resumen de diciembre 2026 y comparación con noviembre; navegación a noviembre y regreso a diciembre. Datos esperados/mostrados: diciembre COP 500.000 de ingresos, COP 20.000 de gastos, COP 480.000 de balance; noviembre COP 450.000, COP 18.000 y COP 432.000; categorías Nómina y Comida. API registró respuestas 200 para los resúmenes mensuales consultados. La base `personal_manager_f5_e2e` no es la base de desarrollo y conserva únicamente registros sintéticos de verificación.
- [x] 🔎 F5: tests automatizados agregados y ejecutados en `frontend/src/app/(app)/page.test.tsx` (2026-12-17): renderizado de totales/comparación/categorías con formato COP exacto, consulta de límites del mes seleccionado y anterior, enlaces de navegación, fallback a mes actual con query inválida, estado vacío distinto de error, redirecciones de sesión y errores 403/red/timeout/500. `npm test` (112 tests), `npm run lint` y `npm run build` en verde.
- [x] 🔎 F7: auditoría a11y manual registrada en `docs/a11y-audit.md`; dashboard con `lang="es"`, error boundary y 404 consistente; headers de seguridad verificados con `npm start` + `curl -I /login` (CSP, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy); sin valores de `.env` en `.next/static` (`secrets_checked=5`, `matches=0`); `npm test` (123 tests), `npm run lint` y `npm run build` en verde (2026-12-17).
- [x] 🔎 ADR-0003 aceptado y el scaffold frontend arranca (`npm run dev` → 200).

- [x] 🔎 Presentación de montos COP (2026-12-22): todas las pantallas usan `frontend/src/lib/format.ts` para mostrar `1.555.455,00` (punto para miles, coma para decimales, dos decimales) sin alterar los strings decimales exactos de API/entradas/validación; `format.test.ts` cubre agrupación, negativos y valores grandes. Backend formatea solo el texto visible del resumen de acción pendiente (`1.555.455,00 COP`) y pide ese formato en el prompt del asistente; tools y confirmación conservan strings exactos. `npm test` (247 tests), `npm run lint`, `npm run build`, `uv run ruff check .` y `uv run pytest -q` (163 tests) en verde.

## 5. Incongruencias documentación ↔ código

| Tema | Dice la documentación | Dice el código |
|---|---|---|
| Borrado de usuario | ADR-0001: admin-only, desactivación lógica | Coincide: desactivación admin-only |
| Estado HTTP de login | 401 real | Coincide: 401 real + `TokenResponse` |
| Algoritmo JWT | `JWT_ALGORITHM` con allowlist | Coincide: HS256/384/512 configurable |
| Categorías | ADR-0001: pertenecen al usuario, unicidad `(user_id, name)`, nunca confiar en `user_id` del cliente | Coincide: servicio y rutas filtran por el actor; otro usuario → 404; no se expone `user_id` |
| Movimientos | ADR-0001/0002: scoped al actor, `amount>0`, categoría del mismo usuario, `currency` COP | Coincide: servicio y rutas filtran por `id` + `user_id`; ajeno/inexistente/soft-deleted → 404 idéntico; categoría ajena/inexistente → 422 idéntico; no se expone `user_id` |
| Dinero | ADR-0002: `NUMERIC(14,2)`, `ROUND_HALF_UP`, solo COP | Coincide: `Decimal` + `quantize`; límites validados; `amount` se serializa como string exacto de 2 decimales |
| Resúmenes | Roadmap B4: balance, por categoría y por período, excluyendo soft-deleted | Coincide: `GET /movements/summary` agrega con `SUM(NUMERIC)`, scoped al actor, agrupa por mes y serializa totales como string |
| Borrado de movimiento | ADR-0002: soft delete, lecturas excluyen `deleted_at IS NOT NULL` | Coincide: `DELETE` setea `deleted_at`; no hay borrado físico |
| Borrado de categoría | ADR-0002: categoría con movimientos no se borra | Coincide: pre-chequeo + FK `ON DELETE RESTRICT` (incluye soft-deleted) |
| Tests | B1: fixtures de BD aislada y suite base | Coincide: `tests/conftest.py` + suite B1 sobre PostgreSQL de test |
| Frontend | F1: login/logout BFF, token en cookie `httpOnly`, cliente API server-only | Coincide: `/login`, `/api/session`, ruta privada y `proxy.ts`; el token no viaja al navegador |
| Categorías (UI) | F3: CRUD, validación de UX y errores del backend explícitos; 401/403 distintos de "vacío" | Coincide: `/categories` pinta la respuesta del backend; las mutaciones pasan por Route Handlers same-origin que validan `Origin` e inyectan el Bearer; 409 se traduce a `duplicate_name` (alta/edición) o `category_in_use` (borrado) |
| Movimientos (UI) | F4: CRUD, validación de UX, monto decimal exacto y filtros; 401/403 distintos de "vacío" | Coincide: `/movements` pinta la respuesta del backend; las mutaciones pasan por Route Handlers same-origin que validan `Origin`, cuerpo e id e inyectan el Bearer; el monto se valida y envía como string; los filtros son de cliente porque `GET /movements/` no acepta filtros ni paginación |
| Cuentas | ADR-0008: saldo inicial editable, saldo derivado, historial mensual, PATCH/DELETE y transferencias entre cuentas propias | Coincide en backend y frontend: `account_service`/`api/accounts.py` derivan saldos del ledger activo, `PATCH`/`DELETE` 404/409 y guardias de propiedad; `movement_service` valida transferencias y excluye `transfer` de `summary`; `/accounts` muestra/gestiona cuentas e historial mensual desde el backend y `/movements` ofrece la opción Transferencia; verificación E2E en verde el 2026-12-18 |
| Presupuestos y recurrentes | ADR-0009: presupuestos mensuales explícitos con progreso derivado; plantillas recurrentes mensuales income/expense con materialización explícita e idempotencia; UI en fase frontend posterior | Coincide en backend/API y frontend: `budget_service`/`recurring_service` y rutas owner-scoped derivan `spent`/`remaining` del ledger activo y generan ocurrencias con `ON CONFLICT DO NOTHING`; respetan corte de hoy, fin de mes, edición/soft-delete y 404/409/422; la migración `c4a8e2f19b70` y sus constraints están cubiertas; `/budgets`, `/recurring-movements` y el panel de presupuestos del mes en `/` usan Route Handlers same-origin, muestran valores del backend y tienen tests RTL/Route Handlers y recorrido en navegador (2026-12-24) |
| IA/asistente | ADR-0010: runtime local OpenAI-compatible solo desde backend, tools tipadas por allowlist sin SQL y confirmación de mutaciones | B7 backend completo: settings de runtime/TTL, `POST /assistant/chat` con 5 tools read-only y `create_movement` como propuesta pendiente; `POST /assistant/actions/{id}/confirm` ejecuta tras validar ownership/dominio (TTL, single-use atómico, replay 409/expiración 410); migración `e5b1d9c3a742` con `assistant_pending_actions` y tests; F6 en `/assistant` usa Route Handlers same-origin y solo escribe al confirmar |

## 6. Decisiones abiertas

Registrar como ADR cuando se decidan:

- [x] Framework/tooling de frontend (ADR-0003), estrategia de auth en navegador (ADR-0004, FE-02) y sistema de diseño base (ADR-0005, FE-04).
- [x] Alcance del dashboard y navegación mensual (ADR-0006); F5 implementada y validada visualmente.
- [x] Cuentas básicas y clasificación de movimientos (ADR-0007); B5 cerrada. Saldos iniciales, cálculo de saldo y transferencias entre cuentas propias quedan decididos en ADR-0008; B5.1 implementada, verificada E2E y cerrada.
- [x] Presupuestos y transacciones recurrentes (ADR-0009, aceptado el 2026-12-18): presupuestos mensuales explícitos por categoría con progreso derivado; plantillas recurrentes mensuales de income/expense con materialización explícita e idempotencia por `(plantilla, fecha programada)`. Implementación B6 backend/API, migración y tests completada el 2026-12-18; UI `/budgets`, `/recurring-movements` e integración en dashboard completada el 2026-12-22 con tests automatizados y recorrida en navegador el 2026-12-24.
- [x] Moneda única COP según ADR-0002; multimoneda y reglas de conversión quedan aplazadas.
- [x] Orquestación IA, runtime local y política de confirmación (ADR-0010, aceptado el 2026-12-22): backend-only OpenAI-compatible, tools tipadas por allowlist y confirmación explícita de mutaciones; B7 backend completo el 2026-12-22 (tools read-only, `create_movement` con acción pendiente persistida y confirmación separada); F6 implementada el 2026-12-23.
- [ ] Respaldo/exportación de datos y límites de privacidad.

## 7. Orden sugerido de trabajo

1. **Cerrar agujeros de seguridad** (SEC-01…SEC-06, DOM-01, OPS-03) — ✅ B0 completado.
2. **Tests base** (B1: TEST-01/02/05) sobre auth y autorización — ✅ B1 completado. TEST-03 cubre ownership de categorías y movimientos (B3); TEST-04 cubre precisión de dinero y agregaciones (B4).
3. **Servicios y rutas financieras** (B2/B3: BE-DOM-03…09) con ownership y validaciones — ✅ B2 (categorías) y ✅ B3 (movimientos).
4. **Resúmenes y tests de dinero** (B4: BE-DOM-10, TEST-04) — ✅ B4 completado.
5. **Frontend**: F0 ✅, FE-02 ✅ (ADR-0004), F1 ✅ (cliente API + auth BFF), F2 ✅ (shell + sistema de diseño, ADR-0005), F3 ✅ (categorías UI, verificada E2E), F4 ✅ (movimientos UI, verificada E2E) F5 ✅ implementada, verificada visualmente y con tests automatizados propios según ADR-0006, y F7 ✅ endurecimiento (a11y, errores, headers/CSP base, CI y tests de flujos críticos).
6. **Saldos e historial de cuentas** (B5.1, ADR-0008) — ✅ B5.1 cerrada el 2026-12-18: backend, frontend y E2E con backend real y BD aislada/desechable verificados (saldo inicial, saldo derivado, historial mensual, `/accounts`, transferencias entre cuentas propias y exclusión de resúmenes).
7. **Presupuestos y recurrentes** (B6, ADR-0009 aceptado el 2026-12-18) — ✅ backend/API, migración `c4a8e2f19b70` y tests completados el 2026-12-18 (130 tests y Ruff en verde); ✅ UI `/budgets`, `/recurring-movements` e integración de presupuestos del mes en `/` completadas el 2026-12-22 (247 tests frontend, lint y build en verde); recorrido en navegador el 2026-12-24.
8. **IA** (B7): ADR-0010 aceptado el 2026-12-22; ✅ B7 backend completo el 2026-12-22: runtime local OpenAI-compatible, `POST /assistant/chat` con tools read-only (`get_monthly_summary`, `get_categories`, `get_accounts`, `get_budgets`, `list_movements`), `create_movement` como acción pendiente persistida con confirmación separada/atómica/single-use (`POST /assistant/actions/{id}/confirm`, migración `e5b1d9c3a742`), errores tipados y 163 tests backend + Ruff en verde; E2E HTTP real completo con LLM local en BD aislada/desechable OK (16 peticiones al modelo). F6 (UI del asistente) implementada el 2026-12-23.
9. Actualizar `architecture.md`, este `status.md` y los ADR a medida que avance.

## 8. Notas menores y deuda

Los hallazgos no bloqueantes se registran en [known-issues.md](known-issues.md). Ese archivo se mantiene hasta poder convertirlos en issues de GitHub; no duplicar aquí.
