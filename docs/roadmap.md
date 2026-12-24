# Roadmap por milestones

**Última revisión:** 2026-12-24.
**Relación con otros docs:** este archivo planifica el orden y las metas; [status.md](status.md) registra el estado real de cada ítem (IDs `BE-*`, `FE-*`, `AI-*`, `OPS-*`, `SEC-*`, `TEST-*`). Si cambia el plan, se actualiza aquí; si cambia el estado, se actualiza `status.md`.

## Prioridades

| Prioridad | Significado |
|---|---|
| **P0** | Bloqueante: seguridad o prerrequisito sin el cual no se puede avanzar ni probar. |
| **P1** | Núcleo funcional del producto. |
| **P2** | Extensión posterior; requiere decisión (ADR) antes de implementar. |

## Regla de fases

Cada fase debe ser **pequeña, verificable y cerrable**. Una fase se cierra solo si se cumplen todos sus "criterios de salida" y sus tests pasan. No se abre una fase de la que dependa otro milestone sin dejar su contrato estable.

---

## Milestone Backend (MB)

Basado en [architecture.md](architecture.md). El backend es la autoridad de auth, validación, cálculo y persistencia.

| Fase | Prioridad | Objetivo | Alcance | Criterios de salida | Depende de |
|---|---|---|---|---|---|
| **B0 · Endurecimiento y arranque** | P0 | Cerrar agujeros de seguridad y permitir operar una BD nueva | SEC-01…06, DOM-01, OPS-03, BE-AUTH-04…12 | Endpoints `/users` protegidos; `DELETE` desactiva (no borra); login devuelve 401 real; bootstrap seguro del primer admin; JWT usa `settings.jwt_algorithm`; CORS restringido; `echo` por entorno; `ruff check .` limpio | — |
| **B1 · Base de pruebas** | P0 | Red de seguridad antes de tocar el dominio | TEST-00…03, TEST-05 | Fixtures de BD aislada; `pytest` verde cubriendo login ok/fallido, inactivo, token inválido/expirado, denegación por rol, upgrade/downgrade de migraciones | B0 |
| **B2 · Categorías** | P1 | Primer recurso financiero con ownership | BE-DOM-03, 06, 08 | CRUD filtrado por `user_id`; unicidad `(user_id, name)`; otro usuario recibe 404/403; no se borra categoría con movimientos activos; tests de ownership | B0, B1 |
| **B3 · Movimientos** | P1 | Registro de ingresos/gastos correcto | BE-DOM-04, 05, 07, 09 | CRUD scoped; `amount>0` con redondeo `ROUND_HALF_UP` y `NUMERIC(14,2)`; `occurred_at`/`currency` validados; categoría pertenece al usuario; soft-delete oculto en lecturas; tests de dinero y ownership | B2 |
| **B4 · Resúmenes** | P1 | Entender la actividad financiera | BE-DOM-10 | Balance, por categoría y por período; excluye soft-deleted; tests de agregación y redondeo | B3 |
| **B5 · Cuentas y movimientos asociados** | P2 | Registrar si ingresos/gastos ocurrieron en Efectivo o en una cuenta bancaria | ADR-0007 + migración, servicios/rutas y UI según alcance | Cuenta Efectivo owner-scoped provisionada por usuario; cuentas bancarias adicionales; movimientos income/expense asociados a cuenta; categorías expresan motivo del gasto/ingreso; ownership y migración cubiertos por tests. Saldos iniciales y transferencias propias requieren decisión aparte | B3 |
| **B5.1 · Saldos e historial de cuentas** | P1 | Saber cuánto hay en cada cuenta y cómo cambió en el tiempo | ADR-0008 + migración, servicios/rutas, UI `/accounts` y tipo `transfer` | Saldo inicial editable; saldo derivado por cuenta (nunca almacenado); historial mensual derivado; transferencias entre cuentas propias excluidas de ingresos/gastos/dashboard; borrado de cuenta referenciada → 409 y Efectivo no borrable; migración con enum y downgrade revisados; tests backend/frontend y UI verificada | B4, B5, ADR-0008 |
| **B6 · Presupuestos y recurrentes** | P2 | Control de gasto y automatización | ADR-0009 + migración, servicios/rutas y tests | ADR-0009 aceptado; presupuestos mensuales explícitos por categoría con progreso derivado; recurrencias mensuales sin duplicados (idempotencia); tests; UI fuera de B6. Implementado en backend/API con migración `c4a8e2f19b70`; UI y panel del dashboard añadidos en fase frontend posterior el 2026-12-22 | B4 |
| **B7 · Frontera de IA y tools** | P2 | Asistente sobre servicios validados | AI-01…03 | ADR aceptado; tools tipadas respaldadas por servicios; sin SQL arbitrario; confirmación de mutaciones; fallos del modelo aislados; tests de tools | B3, B4. ADR-0010 aceptado 2026-12-22; ✅ B7 completada el 2026-12-22: runtime local OpenAI-compatible, `POST /assistant/chat`, tools read-only (`get_monthly_summary`, `get_categories`, `get_accounts`, `get_budgets`, `list_movements`), `create_movement` como acción pendiente persistida con confirmación separada/atómica/single-use (`POST /assistant/actions/{id}/confirm`, migración `e5b1d9c3a742`) y 163 tests backend/Ruff en verde; F6 (UI) es la fase frontend siguiente | B3, B4 |

### Plan de ejecución B5

1. **Persistencia y rollout:** agregar `accounts`, `movements.account_id` y FK compuesta `(account_id, user_id)`; crear Efectivo para cada propietario existente; enlazar cada movimiento histórico a su Efectivo sin alterar importes, fechas, categoría ni soft-delete. Probar upgrade desde el head previo, preservación de datos, constraints y downgrade.
2. **Provisionamiento y API:** crear Efectivo en la misma transacción que cada usuario nuevo (incluido bootstrap de admin); exponer `GET/POST /accounts/` autenticados, owner-scoped y con conflicto de nombre consistente.
3. **Movimientos:** requerir una cuenta propia al crear; permitir cambiarla al editar; devolver `account_id`; conservar aislamiento de resúmenes y borrado lógico. Probar IDs desconocidos/ajenos, PATCH inválido, serialización y regresión de totales.
4. **Frontend e integración:** leer/crear cuentas mediante el BFF same-origin; mostrar cuentas y selector en alta/edición de movimiento; validar formularios, errores y expiración de sesión. Probar UI, handlers y flujo con backend real.
5. **Gate de cierre:** aplicar migración en BD desechable con datos legacy y revisar downgrade; suite backend completa y Ruff; tests, lint y build frontend; prueba E2E con backend real. No calcular balances de cuenta ni introducir saldo inicial/transferencias.

**Estado:** ✅ B5 cerrada el 2026-12-14. La migración/backfill y su protección de downgrade se verificaron en PostgreSQL; backend (101 tests y Ruff) y frontend (106 tests, lint y build) pasan. El usuario confirmó el recorrido integrado en el portal local: cuenta Efectivo, cuenta adicional y asociación/cambio de cuenta en movimientos. La migración se aplicó a la base local de desarrollo.

### Plan de ejecución B5.1

1. **Persistencia:** agregar `accounts.opening_balance`; hacer `movements.category_id` nullable; agregar `movements.transfer_account_id`, FK compuesta `(transfer_account_id, user_id)` y CHECKs de forma (`transfer` sin categoría, income/expense con categoría); agregar `transfer` al enum `movementtype` con downgrade probado. Revisar upgrade/downgrade en BD desechable.
2. **Servicios y API:** saldo derivado y owner-scoped en `GET /accounts/`; historial mensual derivado en `GET /accounts/{id}/balance-history`; PATCH de nombre/saldo inicial con 409 de duplicado; DELETE con 409 si hay movimientos (incluidos soft-deleted) y Efectivo no borrable; validación de transferencias (origen ≠ destino, ambas propias, sin categoría) y exclusión explícita de transferencias en resúmenes.
3. **Frontend:** sección `/accounts` con alta (saldo inicial), renombrado, edición de saldo, borrado confirmado y saldo/historial mensual; opción `Transferencia` en el formulario de movimientos que oculta categoría y pide cuenta destino; cuentas y transferencias visibles en el listado.
4. **Gate de cierre:** migración con datos legacy y downgrade; suite backend completa y Ruff; tests, lint y build frontend; prueba E2E con backend real; verificar que las transferencias no alteran dashboard ni resúmenes.

**Estado:** ✅ B5.1 cerrada el 2026-12-18. ADR-0008 aceptado el 2026-12-17. Pasos 1–4 completados: persistencia (migración `9b2e4d7a1c63`, modelos y tests de upgrade/downgrade/constraints), backend de servicios/API (saldo derivado, historial mensual, PATCH/DELETE de cuentas, transferencias validadas y excluidas de resúmenes; 113 tests y Ruff en verde), frontend (`/accounts` con alta/saldo inicial/renombrado/edición/borrado confirmado e historial mensual; `Transferencia` en `/movements` con origen/destino, edición sin cambio de tipo y listado origen → destino; Route Handlers same-origin; 173 tests, lint y build en verde) y gate de cierre: migración sobre BD aislada/desechable y E2E en Chrome headless contra backend real (login, cuentas, historial, 409 por defecto/en uso, transferencia creada/editada y dashboard sin alterar totales). Comandos rerun en verde el 2026-12-18; BD desechable eliminada sin tocar la de desarrollo.

### Plan de ejecución B6

1. **Persistencia:** agregar `budgets`, `recurring_movements` y columnas `recurring_movement_id`/`scheduled_occurrence_date` en `movements`, con FKs compuestas por owner, CHECKs de forma/rango, unicidad por presupuesto y por ocurrencia de plantilla, cascada de presupuestos al borrar categoría y RESTRICT de plantilla referenciada; revisar upgrade/downgrade en BD temporal. Migración `c4a8e2f19b70`.
2. **Servicios y API:** CRUD owner-scoped de presupuestos con `spent`/`remaining` derivados del ledger activo; CRUD/desactivación de plantillas recurrentes mensuales income/expense; `POST /recurring-movements/generate` explícito e idempotente con ajuste de fin de mes, corte en `min(end_date, today)` y protección ante concurrencia; bloqueo 409 de categoría/cuenta con plantilla activa. UI fuera de B6.
3. **Gate de cierre:** migración con datos legacy y downgrade; suite backend completa y Ruff; sin cambios frontend en B6.

**Estado:** ✅ B6 backend/API cerrada el 2026-12-18. ADR-0009 aceptado el 2026-12-18. Pasos 1–3 completados: migración `c4a8e2f19b70` con upgrade/downgrade y constraints probados; `budgets` y `recurring-movements` con generación idempotente/concurrente, aislamiento por owner, reglas de dinero/fechas y bloqueos 409; backend con 130 tests y Ruff en verde. La fase frontend posterior de UI de presupuestos y recurrentes (incluida la integración de presupuestos del mes en el dashboard) quedó implementada el 2026-12-22: `/budgets`, `/recurring-movements`, Route Handlers same-origin y tests automatizados; frontend con 247 tests, lint y build en verde. El recorrido en navegador contra backend real se completó el 2026-12-24 (FE-19 y FE-20).

**Estado B7:** ✅ cerrada (2026-12-22). ADR-0010 aceptado. Implementado el runtime local OpenAI-compatible configurable en backend (`AI_BASE_URL`, `AI_MODEL`, timeout, rondas y TTL de acciones pendientes), `POST /assistant/chat` autenticado, el bucle de tools acotado y las tools read-only owner-scoped `get_monthly_summary`, `get_categories`, `get_accounts`, `get_budgets` y `list_movements`. La mutación `create_movement` solo devuelve una acción pendiente persistida en `assistant_pending_actions` (migración `e5b1d9c3a742`, TTL, vínculo al owner, un solo uso) que se ejecuta únicamente con `POST /assistant/actions/{id}/confirm` autenticado tras revalidar dominio/ownership dentro de la transacción; replay→409, expirada→410 y ajena/inexistente→404. Errores del modelo aislados en 503/504/502 y argumentos/tools inválidos devueltos al modelo sin ejecutar. Backend: 163 tests y Ruff en verde; migración cubierta en `tests/test_migrations.py`. E2E HTTP real completo verificado el 2026-12-22 con backend, BD aislada/desechable migrada a head y runtime local Qwen 3.5 (16 peticiones reales al modelo): 401 sin auth, 5 tools read-only owner-scoped con cifras exactas (`1234.56`/`234.56`/`1000.00`/`500.00`/`234.56`/`265.44`), propuesta de `create_movement` sin escritura, confirmación ajena→404, confirmación propia→200 con un solo movimiento `45.75`, replay→409 sin duplicado, expirada→410 y revalidación de dominio fallida→422 con rollback y acción sin consumir; la BD desechable se eliminó y la de desarrollo no se tocó. F6 (UI del asistente) se implementó el 2026-12-23.

## Milestone Frontend (MF)

Basado en `frontend/AGENTS.md`. Depende de que el backend exponga contratos estables.

| Fase | Prioridad | Objetivo | Alcance | Criterios de salida | Depende de |
|---|---|---|---|---|---|
| **F0 · Stack y scaffold** | P0 | Decidir y crear la base del frontend | FE-01; ADR de frontend (framework, router, TS, package manager, estilos, testing) | ADR aceptado; app arranca; lint y test configurados y ejecutándose en CI/local | — |
| **F1 · Cliente API y autenticación** | P0 | Hablar con el backend de forma segura | FE-02, FE-03 (cliente tipado, login, token storage, 401/403) | Login/logout funcional; token almacenado según decisión de seguridad; 401/403 tratados distinto de "vacío"; contratos sincronizados con schemas | F0, B0 |
| **F2 · Shell y sistema de diseño** | P1 | Marco accesible y consistente | Layout, navegación, componentes base, estados carga/vacío/error | Navegación por teclado; HTML semántico; componentes reutilizables; responsive base | F0 |
| **F3 · Categorías (UI)** | P1 | Gestionar categorías | Listar/crear/editar/borrar con estados y confirmación | CRUD contra API real; validación de UX; errores backend mostrados; tests de formularios | F1, F2, B2 |
| **F4 · Movimientos (UI)** | P1 | Registrar y revisar movimientos | Alta/edición/borrado lógico, filtros por fecha/categoría/tipo | Formulario validado; montos y fechas correctos; confirmación de borrado; tests de flujo | F1, F2, F3, B3 |
| **F5 · Dashboard y resúmenes** | P1 | Ver balance y patrones del mes | Resumen del mes seleccionado con ingresos, gastos, balance, categorías y comparación con el mes anterior; navegación entre meses (ADR-0006); presupuestos del mes seleccionado desde el backend (ADR-0009) | Datos del backend como única verdad; estados vacío/error; mes actual por defecto; navegación mensual; no persiste ni recalcula balances en frontend | F4, B4 |
| **F6 · Asistente (UI)** | P2 | Chat con tools | Conversación, confirmación de acciones, manejo de fallos | No llama a Ollama directo desde el navegador; mutaciones requieren confirmación; render de salida no ejecutable | F5, B7 (B7 backend cerrada 2026-12-22) |
| **F7 · Endurecimiento** | P2 | Calidad continua | A11y, responsive, seguridad, observabilidad básica | Auditoría a11y; manejo de errores consistente; sin secretos en bundle; tests de flujos críticos | F2–F5 |

**Estado F6:** implementada el 2026-12-23 en `/assistant` y probada por el propietario en el navegador; ese día se añadieron formato en las respuestas, desplazamiento solo de los mensajes y un límite de temas. Route Handlers same-origin, historial recortado, reintento tras confirmación incierta, mensajes por código de error y tarjeta armada en el frontend ([ADR-0011](decisions/0011-frontend-information-architecture.md)), con pruebas, lint y build en verde y un recorrido en navegador con el modelo local y una base desechable. El recorrido encontró montos mal interpretados por el modelo, corregidos en el backend el mismo día ([KI-BE-010](known-issues.md)).

---

### Contraseñas y protección del admin

**Estado:** [ADR-0013](decisions/0013-password-change-and-admin-protection.md) implementado y verificado el 2026-12-24. Alcance reducido: cambiar la contraseña propia cerrando las demás sesiones, impedir desactivar al último admin y recuperar cuentas con un comando del servidor. La pantalla "Usuarios" queda fuera.

**ADR-0011:** las fases 3 (movimientos por mes), 4 (saldos en Inicio y presupuestos por mes) y 5 (aviso de recurrentes vencidos) de [ADR-0011](decisions/0011-frontend-information-architecture.md) se implementaron y verificaron en navegador el 2026-12-24. No quedan fases abiertas en este roadmap; lo siguiente requiere una decisión del propietario ([status.md](status.md) §6).

## Secuencia sugerida

```text
Backend:  B0 → B1 → B2 → B3 → B4 ─┬→ B5 → B5.1
                                   ├→ B6
                                   └→ B7
Frontend: F0 → F1 → F2 → F3 → F4 → F5 → F6
                     (F1 puede avanzar en paralelo con B1–B2
                      una vez B0 deja login y contratos estables)
```

**Hitos de integración (gates):**

1. **Gate 1 — Seguro para usar:** cierra B0 + B1. Sin esto no se construye dominio ni frontend contra el API.
2. **Gate 2 — Ledger mínimo:** cierra B2 + B3. Habilita F3 + F4.
3. **Gate 3 — Visibilidad:** cierra B4. Habilita F5.
4. **Gate 4 — Asistente:** cierra B7. Habilita F6.
5. **Gate 5 — Producto estable:** cierra F7 + B5/B5.1/B6 según prioridad de negocio.

## Seguimiento

- Cada fase del roadmap agrupa IDs de `status.md`; al cerrar una fase, actualiza el estado de esos IDs allí.
- Si vas a usar GitHub, estos dos milestones (`MB`, `MF`) se mapean 1:1 a *milestones* y cada fase a una *issue* con checklist de criterios de salida.
- No marcar una fase como cerrada sin tests ejecutados; no declarar verde lo que no se corrió.
