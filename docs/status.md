# Estado del proyecto y trazabilidad

**Última revisión:** 2026-12-11, sobre el commit `cd4fc1a`.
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
| BE-AUTH-03 | 🟡 | Login de usuario | `api/auth.py` — ver BE-AUTH-06 |
| BE-AUTHZ-01 | ✅ | Dependencia `require_role` para ADMIN | `api/dependencies.py:97` |
| BE-USER-01 | ✅ | Modelo `User` (UUID, email único, rol, `active`, timestamps) | `models/user.py` |
| BE-USER-02 | ✅ | Servicio de usuario: crear, listar, eliminar, autenticar | `services/user_service.py` |
| BE-USER-03 | ✅ | Endpoints `/users` (`me`, crear, listar, eliminar) | `api/users.py` |
| BE-DOM-01 | ✅ | Modelo `Category` con `user_id` y unicidad `(user_id, name)` | `models/category.py` |
| BE-DOM-02 | ✅ | Modelo `Movement` con `user_id`, tipo, `NUMERIC(14,2)`, `currency`, `occurred_at`, `deleted_at`, `created_at` | `models/movement.py` |
| BE-DB-01 | ✅ | SQLAlchemy async + `asyncpg`, sesión por request | `core/database.py` |
| BE-MIG-01 | ✅ | Migración users | `alembic/versions/4c0939cca21c_*` |
| BE-MIG-02 | ✅ | Migración categories + movements | `alembic/versions/072ae66ec1ce_*` |
| BE-MIG-03 | ✅ | Migración ownership + money/dates/audit | `alembic/versions/798da5c8dae3_*` |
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
| FE-00 | ⛔ | `frontend/` solo contiene instrucciones; sin código, sin stack elegido. |
| AI-00 | ⛔ | Sin integración de Ollama/LLM ni orquestación de tools. |

## 2. Defectos e incongruencias (prioridad alta)

Estos son problemas reales detectados en el código actual, no ideas de roadmap.

| ID | Estado | Hallazgo | Impacto | Ubicación |
|---|---|---|---|---|
| SEC-01 | 🐞 | `GET /users/` no tiene dependencia de autenticación. | Cualquiera puede listar todos los usuarios (emails, roles). | `api/users.py:68` |
| SEC-02 | 🐞 | `DELETE /users/{user_id}` no tiene autenticación ni rol, y hace **borrado físico**. | Cualquiera puede borrar cuentas; contradice ADR-0001 (solo admin, desactivar con `active=false`). | `api/users.py:81`, `services/user_service.py:44` |
| SEC-03 | 🐞 | `POST /auth/login` devuelve `{"status": 401}` con HTTP 200 en fallo. | El cliente ve éxito a nivel HTTP; contratos y tests incorrectos. | `api/auth.py:24` |
| SEC-04 | 🐞 | `JWT_ALGORITHM` existe en settings pero el código fija `"HS256"` al firmar y al decodificar. | Configuración engañosa; cambiar el setting no tiene efecto. | `core/security.py:22`, `api/dependencies.py:30` |
| SEC-05 | 🐞 | `database.py` crea el engine con `echo=True`. | Registra todas las consultas SQL (posible filtración de datos financieros) y ruido en prod. | `core/database.py:10` |
| SEC-06 | 🐞 | No hay `CORS` configurado ni manejador global de excepciones. | Bloquea el frontend y produce respuestas de error inconsistentes. | `main.py` |
| OPS-03 | 🐞 | No existe forma de crear el **primer admin**: `POST /users/` exige ADMIN, pero no hay seed/migración que cree un admin ni endpoint de bootstrap. | En una BD nueva no se puede operar el API. | `api/users.py:36`, `services/user_service.py` |
| DOM-01 | 🐞 | `delete_user` hace `db.delete` (borrado físico) en vez de `active=false`. | Pérdida de historial financiero; contradice ADR-0001. | `services/user_service.py:57` |
| DOC-02 | 🐞 | `architecture.md` §6 afirma que la desactivación admin-only "está implementada"; el código no la implementa. | Documentación desactualizada. | `docs/architecture.md:170` |

## 3. Pendientes (backlog)

### 3.1 Seguridad y autenticación — backend

| ID | Estado | Tarea |
|---|---|---|
| BE-AUTH-04 | ⛔ | Proteger `GET /users/` (admin-only o eliminar el endpoint). |
| BE-AUTH-05 | ⛔ | Reescribir `DELETE /users/{id}` como desactivación admin-only (ADR-0001). |
| BE-AUTH-06 | ⛔ | `POST /auth/login`: devolver HTTP 401 real en credenciales inválidas (y `TokenResponse`). |
| BE-AUTH-07 | ⛔ | Usar `settings.jwt_algorithm` con allowlist al firmar y decodificar. |
| BE-AUTH-08 | ⛔ | Validación de contraseña (longitud/fortaleza) en `UserCreate`. |
| BE-AUTH-09 | ⛔ | Bootstrap seguro del primer admin (seed CLI/migración), sin exponerlo por HTTP. |
| BE-AUTH-10 | ⛔ | Revisar si el token debe incluir `role` (hoy se resuelve desde BD; el claim es redundante). |
| BE-AUTH-11 | ⛔ | CORS restringido y manejadores de excepción centralizados. |
| BE-AUTH-12 | ⛔ | Control de `echo=True` por entorno (`settings`), no fijo. |

### 3.2 Dominio financiero — backend

| ID | Estado | Tarea |
|---|---|---|
| BE-DOM-03 | ⛔ | Servicios de categorías con filtro por `user_id` (crear/listar/editar/borrar). |
| BE-DOM-04 | ⛔ | Servicios de movimientos con filtro por `user_id`, validaciones de `amount>0`, `occurred_at`, `currency`. |
| BE-DOM-05 | ⛔ | Invariante: `movement.category_id` debe pertenecer al mismo usuario (ADR-0001). |
| BE-DOM-06 | ⛔ | Rutas REST para categorías y movimientos (hoy no existen). |
| BE-DOM-07 | ⛔ | Excluir `deleted_at IS NOT NULL` en lecturas; borrado lógico de movimientos. |
| BE-DOM-08 | ⛔ | Impedir borrar categoría con movimientos no borrados (ADR-0002); evaluar FK `ON DELETE RESTRICT`. |
| BE-DOM-09 | ⛔ | Redondeo `ROUND_HALF_UP` a 2 decimales en la frontera de servicio. |
| BE-DOM-10 | ⛔ | Resúmenes/agregaciones (balance, por categoría, por período) excluyendo soft-deleted. |

### 3.3 Pruebas

| ID | Estado | Tarea |
|---|---|---|
| TEST-00 | ⛔ | El directorio `backend/tests/` está vacío; no hay fixtures ni tests. |
| TEST-01 | ⛔ | Fixtures de BD aislada y configuración de test. |
| TEST-02 | ⛔ | Tests de auth: login ok/fallido, inactivo, token malformado/expirado, roles. |
| TEST-03 | ⛔ | Tests de autorización/ownership: acceso cruzado entre usuarios. |
| TEST-04 | ⛔ | Tests de dinero: precisión, redondeo, totales, exclusión de soft-deleted. |
| TEST-05 | ⛔ | Tests de migraciones (upgrade/downgrade) sobre BD limpia. |

### 3.4 Frontend

| ID | Estado | Tarea |
|---|---|---|
| FE-01 | ⛔ | Elegir stack y registrarlo como ADR antes de scaffoldear (Next.js solo discutido). |
| FE-02 | ⛔ | Estrategia de autenticación/token en navegador (XSS/CSRF). |
| FE-03 | ⛔ | Cliente API tipado, manejo de 401/403 y estados de carga/error/vacío. |

### 3.5 IA

| ID | Estado | Tarea |
|---|---|---|
| AI-01 | ⛔ | Definir orquestación y runtime local (Ollama/Qwen no integrados). |
| AI-02 | ⛔ | Registro de tools tipadas respaldadas por servicios; sin SQL arbitrario. |
| AI-03 | ⛔ | Confirmación para mutaciones y manejo de fallos del modelo. |

## 4. Qué hay que probar / validar (checklist)

Marca cada uno solo cuando se haya ejecutado de verdad.

- [ ] 🔎 `docker compose up -d postgres` levanta Postgres en `5433`.
- [ ] 🔎 `uv run alembic upgrade head` aplica las 3 migraciones sobre BD limpia.
- [ ] 🔎 `uv run alembic downgrade base` revierte sin errores (probar en BD de prueba).
- [ ] 🔎 La migración `798da5c8dae3` falla con mensaje claro si categories/movements tienen filas.
- [ ] 🔎 Arranque del API y `/health` responde 200.
- [ ] 🔎 Login con credenciales válidas devuelve token usable en `/users/me`.
- [ ] 🔎 Login inválido devuelve HTTP 401 real (tras BE-AUTH-06).
- [ ] 🔎 Token expirado/malformado/inactivo devuelve 401.
- [ ] 🔎 `GET /users/` y `DELETE /users/{id}` exigen auth/rol (tras SEC-01/02).
- [ ] 🔎 `DELETE /users/{id}` desactiva (`active=false`) y preserva historial (tras SEC-02/DOM-01).
- [ ] 🔎 Un usuario no puede leer ni escribir movimientos/categorías de otro (tras BE-DOM-03/04/05).
- [ ] 🔎 `amount` con más de 2 decimales se redondea y persiste como `NUMERIC(14,2)`.
- [ ] 🔎 Movimientos soft-deleted no aparecen en listados ni agregaciones.
- [ ] 🔎 No se puede borrar una categoría con movimientos activos.
- [ ] 🔎 No se filtra `password_hash` en ninguna respuesta.
- [ ] 🔎 `ruff check .` pasa sin errores.

## 5. Incongruencias documentación ↔ código

| Tema | Dice la documentación | Dice el código |
|---|---|---|
| Borrado de usuario | ADR-0001: admin-only, desactivación lógica | `delete_user` borra físicamente, sin auth |
| Estado HTTP de login | README/architecture: pendiente de corregir | Devuelve HTTP 200 con `status` en el cuerpo |
| Algoritmo JWT | Settings incluye `JWT_ALGORITHM` | Fijo en `HS256`, setting sin uso |
| Tests | README: "no committed tests" | Correcto: `backend/tests/` vacío |
| Frontend | Sin implementación | Correcto: solo `AGENTS.md` |
| IA/Ollama | No integrado | Correcto: sin código |

## 6. Decisiones abiertas

Registrar como ADR cuando se decidan:

- [ ] Framework/tooling de frontend y estrategia de auth en navegador (FE-01/FE-02).
- [ ] Modelo de cuentas (efectivo/banco/crédito), transferencias vs ingreso/gasto.
- [ ] Presupuestos y transacciones recurrentes.
- [ ] Multimoneda y reglas de conversión (hoy solo `COP`).
- [ ] Ubicación de la orquestación IA, runtime y política de confirmación.
- [ ] Respaldo/exportación de datos y límites de privacidad.

## 7. Orden sugerido de trabajo

1. **Cerrar agujeros de seguridad** (SEC-01…SEC-06, DOM-01, OPS-03): auth de endpoints, desactivación, login 401, bootstrap admin, JWT, CORS/errores, `echo`.
2. **Tests base** (TEST-01/02/03) sobre auth y autorización antes de tocar el dominio financiero.
3. **Servicios y rutas financieras** (BE-DOM-03…10) con ownership y validaciones.
4. **Tests de dinero y ownership** (TEST-04/05).
5. **Decisiones de frontend e IA** y luego su implementación.
6. Actualizar `architecture.md`, este `status.md` y los ADR a medida que avance.

## 8. Notas menores de limpieza (no bloqueantes)

- `schemas/auth.py` (`LoginRequest`, `TokenResponse`) está duplicado/sin uso; `auth.py` usa `UserLogin`. Consolidar.
- `main.py` no define versión de API ni metadatos; considerar al estabilizar contratos.
- `Movement.category_id` y `Category` FK no fijan `ondelete`; revisar contra ADR-0002.
- `Movement.user_id` tiene índice simple y compuesto (`user_id`,`occurred_at`); evaluar si el simple es redundante.
- Falta `.env.example` aunque README lo menciona como buena práctica.
