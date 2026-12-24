# Auditoría de accesibilidad (F7)

**Fecha:** 2026-12-17
**Alcance:** frontend Next.js (`/login`, `/`, `/categories`, `/movements`, shell privado y estados de carga/error/vacío).
**Método:** revisión manual de código y tests RTL existentes; sin herramienta automatizada tipo axe (no se añadió dependencia).

> **Desactualizada (2026-12-23):** no cubre el sistema de diseño actual, la interfaz bilingüe, el menú vigente, `/budgets`, `/recurring-movements`, `/accounts` ni `/assistant`. No se planea una nueva auditoría: es un proyecto personal y el propietario decidió que no es prioridad.

## Verificado

- Un solo `<h1>` por página vía `Page`; jerarquía de encabezados `h1 → h2 → h3` en dashboard.
- Landmarks: `header`, `nav aria-label="Main"`, `main#main-content`; skip link `#main-content` en el shell privado.
- Foco visible (`focus-visible:outline-2`) en enlaces, botones, inputs y selects; `aria-current="page"` en la navegación.
- Controles de formulario con `<label htmlFor>` asociado; `aria-invalid` y `aria-describedby` para hint/error; errores con `role="alert"`.
- Confirmaciones de borrado en dos pasos con botones etiquetados; botones repetidos por fila con `aria-label` que incluye categoría/monto/fecha.
- Estados de carga con `role="status"` y `aria-busy="true"`.
- Navegación mensual del dashboard con enlaces `rel="prev"`/`rel="next"`, `aria-label` descriptivo y `aria-live="polite"` en el mes visible.
- `<html lang>` sigue el idioma elegido, español o inglés (desde el 2026-12-23).

## Corregido en F7

- `<main>` del dashboard pasó a declarar `lang="es"` para lectores de pantalla (WCAG 3.1.2).
- Errores inesperados de página tienen frontera propia (`(app)/error.tsx`) con estado `role="alert"` y botón de reintento.
- Página 404 consistente con `Page` + `EmptyState` y enlace al dashboard.

## Pendiente / limitaciones conocidas

- Contraste y recorrido con lector de pantalla real no auditados con herramienta; revisión manual y verificación visual previa (F2–F5) a 375px.
- CSP usa `'unsafe-inline'` para los scripts inline de Next.js; nonce por petición queda como endurecimiento futuro.
