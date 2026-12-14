# Roadmap por milestones

**Última revisión:** 2026-12-14.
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
| **B6 · Presupuestos y recurrentes** | P2 | Control de gasto y automatización | ADR nuevo + servicios/rutas | ADR aceptado; recurrencias sin duplicados (idempotencia); tests | B4 |
| **B7 · Frontera de IA y tools** | P2 | Asistente sobre servicios validados | AI-01…03 | ADR aceptado; tools tipadas respaldadas por servicios; sin SQL arbitrario; confirmación de mutaciones; fallos del modelo aislados; tests de tools | B3, B4 |

### Plan de ejecución B5

1. **Persistencia y rollout:** agregar `accounts`, `movements.account_id` y FK compuesta `(account_id, user_id)`; crear Efectivo para cada propietario existente; enlazar cada movimiento histórico a su Efectivo sin alterar importes, fechas, categoría ni soft-delete. Probar upgrade desde el head previo, preservación de datos, constraints y downgrade.
2. **Provisionamiento y API:** crear Efectivo en la misma transacción que cada usuario nuevo (incluido bootstrap de admin); exponer `GET/POST /accounts/` autenticados, owner-scoped y con conflicto de nombre consistente.
3. **Movimientos:** requerir una cuenta propia al crear; permitir cambiarla al editar; devolver `account_id`; conservar aislamiento de resúmenes y borrado lógico. Probar IDs desconocidos/ajenos, PATCH inválido, serialización y regresión de totales.
4. **Frontend e integración:** leer/crear cuentas mediante el BFF same-origin; mostrar cuentas y selector en alta/edición de movimiento; validar formularios, errores y expiración de sesión. Probar UI, handlers y flujo con backend real.
5. **Gate de cierre:** aplicar migración en BD desechable con datos legacy y revisar downgrade; suite backend completa y Ruff; tests, lint y build frontend; prueba E2E con backend real. No calcular balances de cuenta ni introducir saldo inicial/transferencias.

**Estado:** ✅ B5 cerrada el 2026-12-14. La migración/backfill y su protección de downgrade se verificaron en PostgreSQL; backend (101 tests y Ruff) y frontend (106 tests, lint y build) pasan. El usuario confirmó el recorrido integrado en el portal local: cuenta Efectivo, cuenta adicional y asociación/cambio de cuenta en movimientos. La migración se aplicó a la base local de desarrollo.

## Milestone Frontend (MF)

Basado en `frontend/AGENTS.md`. Depende de que el backend exponga contratos estables.

| Fase | Prioridad | Objetivo | Alcance | Criterios de salida | Depende de |
|---|---|---|---|---|---|
| **F0 · Stack y scaffold** | P0 | Decidir y crear la base del frontend | FE-01; ADR de frontend (framework, router, TS, package manager, estilos, testing) | ADR aceptado; app arranca; lint y test configurados y ejecutándose en CI/local | — |
| **F1 · Cliente API y autenticación** | P0 | Hablar con el backend de forma segura | FE-02, FE-03 (cliente tipado, login, token storage, 401/403) | Login/logout funcional; token almacenado según decisión de seguridad; 401/403 tratados distinto de "vacío"; contratos sincronizados con schemas | F0, B0 |
| **F2 · Shell y sistema de diseño** | P1 | Marco accesible y consistente | Layout, navegación, componentes base, estados carga/vacío/error | Navegación por teclado; HTML semántico; componentes reutilizables; responsive base | F0 |
| **F3 · Categorías (UI)** | P1 | Gestionar categorías | Listar/crear/editar/borrar con estados y confirmación | CRUD contra API real; validación de UX; errores backend mostrados; tests de formularios | F1, F2, B2 |
| **F4 · Movimientos (UI)** | P1 | Registrar y revisar movimientos | Alta/edición/borrado lógico, filtros por fecha/categoría/tipo | Formulario validado; montos y fechas correctos; confirmación de borrado; tests de flujo | F1, F2, F3, B3 |
| **F5 · Dashboard y resúmenes** | P1 | Ver balance y patrones del mes | Resumen del mes seleccionado con ingresos, gastos, balance, categorías y comparación con el mes anterior; navegación entre meses (ADR-0006) | Datos del backend como única verdad; estados vacío/error; mes actual por defecto; navegación mensual; no persiste ni recalcula balances en frontend | F4, B4 |
| **F6 · Asistente (UI)** | P2 | Chat con tools | Conversación, confirmación de acciones, manejo de fallos | No llama a Ollama directo desde el navegador; mutaciones requieren confirmación; render de salida no ejecutable | F5, B7 |
| **F7 · Endurecimiento** | P2 | Calidad continua | A11y, responsive, seguridad, observabilidad básica | Auditoría a11y; manejo de errores consistente; sin secretos en bundle; tests de flujos críticos | F2–F5 |

---

## Secuencia sugerida

```text
Backend:  B0 → B1 → B2 → B3 → B4 ─┬→ B5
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
5. **Gate 5 — Producto estable:** cierra F7 + B5/B6 según prioridad de negocio.

## Seguimiento

- Cada fase del roadmap agrupa IDs de `status.md`; al cerrar una fase, actualiza el estado de esos IDs allí.
- Si vas a usar GitHub, estos dos milestones (`MB`, `MF`) se mapean 1:1 a *milestones* y cada fase a una *issue* con checklist de criterios de salida.
- No marcar una fase como cerrada sin tests ejecutados; no declarar verde lo que no se corrió.
