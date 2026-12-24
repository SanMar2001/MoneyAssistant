# Sistema de diseño

Guía breve de la interfaz de MoneyAssistant. La decisión y sus alternativas están
en [ADR-0012](decisions/0012-design-system.md) (aceptado). Los valores viven en
`frontend/src/app/globals.css`; si esta guía y el código difieren, manda el código.

## Principios

1. **Blanco, negro y gris.** La jerarquía sale del tamaño, el espacio, las líneas
   finas y una sombra suave (`shadow-lift`) en bloques y propuestas. Sin degradados.
2. **El color significa algo.** Solo marca ingresos, gastos, errores y presupuestos
   excedidos, y siempre lo acompaña un signo, un ícono o un texto.
3. **La cifra manda.** El dinero va en números tabulares y es lo más grande de su
   bloque.
4. **Punteado es provisional; continuo es real.** Una propuesta sin confirmar tiene
   borde punteado y pasa a continuo cuando se registra. Los estados vacíos también
   van punteados.
5. **La geometría explica.** Los dibujos de línea fina representan algo del producto.
   No se agregan como adorno.

## Tema

`ThemeSelector` ofrece Sistema, Claro y Oscuro en el menú y en el inicio de sesión.

- La elección se guarda en la cookie `ma_theme` durante un año. Sin cookie, se sigue
  al sistema.
- El servidor lee la cookie y escribe `data-theme` en `<html>`, así la primera imagen
  ya sale con el tema correcto y sin scripts en línea.
- El cambio usa un fundido de 320 ms con View Transitions. Si el navegador no lo
  admite o la persona prefiere menos movimiento, es inmediato.

## Idioma

`LanguageSelector` ofrece Español y English (ES/EN) junto al selector de tema.

- Los textos viven en `frontend/src/lib/i18n/es.ts` y `en.ts`, con las mismas claves.
  Ningún componente lleva textos escritos directamente.
- La elección se guarda en la cookie `ma_locale` durante un año. Sin cookie, la interfaz
  sale en español.
- Las fechas y los meses se muestran con `lib/dates.ts`; los montos no cambian con el
  idioma.
- En pantallas de menos de 520 px, la cabecera muestra la marca sin el nombre para que
  quepan ambos selectores.

## Tokens

Cada color define su valor claro y oscuro una sola vez con `light-dark()`. En los
componentes no se usan `dark:` ni colores de la paleta de Tailwind.

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `canvas` | `#ffffff` | `#000000` | Fondo de página y campos |
| `panel` | `#f2f2f2` | `#161616` | Bloques planos |
| `panel-strong` | `#e4e4e4` | `#2a2a2a` | Botón secundario, pista de progreso |
| `line` | `#e0e0e0` | `#2e2e2e` | Divisiones |
| `line-strong` | `#838383` | `#7a7a7a` | Bordes de controles (3:1 o más) |
| `ink` | `#000000` | `#ffffff` | Texto, acción principal, foco |
| `muted` | `#5e5e5e` | `#a3a3a3` | Texto secundario y segunda línea de títulos |
| `income` | `#17663a` | `#7ccf9b` | Ingresos y confirmaciones |
| `expense` | `#8a4710` | `#e3ab7c` | Gastos |
| `danger` | `#b3261e` | `#ff8f86` | Errores, borrados, presupuesto excedido |

- **Tipografía:** Hanken Grotesk variable, servida desde el proyecto
  (`src/app/fonts/`, licencia OFL). Títulos en peso medio y con espaciado cerrado;
  `text-figure` para la cifra principal de una pantalla.
- **Espaciado:** la escala de 4 px de Tailwind. Referencias: 8 px entre bloques, 16 px
  en cada fila y 40–56 px entre secciones.
- **Formas:** bloques rectos, botones en píldora y campos con esquinas de 4 px.
- **Movimiento:** 160 ms en controles. Las entradas ocurren una sola vez:
  `animate-rise` (contenido y mensajes), `animate-drop` (monedas) y `animate-grow`
  (barras de presupuesto). `animate-pulse` (el signo de la marca) y `animate-sweep`
  son para esperas; `animate-orbit`, para el dibujo inicial del asistente. Solo se
  animan opacidad y transformaciones, y `prefers-reduced-motion` las desactiva.

## Clases de apoyo

| Clase | Cuándo usarla |
|---|---|
| `panel` | Bloque gris para una cifra, un dibujo o un resumen |
| `rows` | Listas: filas separadas por líneas, no una caja por fila |
| `heading` | Títulos de sección; con `text-muted`, su segunda línea |
| `field` | Campos nativos; `TextField` y `SelectField` ya la incluyen |
| `link` | Enlaces dentro de un texto |

Los formularios van directamente sobre la página, sin caja.

## Componentes

Están en `frontend/src/components/`.

| Componente | Cuándo usarlo |
|---|---|
| `Page` | Toda pantalla del menú: contiene el `<main>` y el único `<h1>` |
| `AppNav` | Menú lateral desde 1024 px; en pantallas menores, arriba y con salto de línea |
| `MovementsNav` | Subnavegación en píldoras sobre el título; el layout la muestra solo en Movimientos, Recurrentes y Categorías |
| `PasswordLink` | Enlace a `/password` junto a "Salir"; no es un destino del menú |
| `ThemeSelector` | Elegir el tema; uno por pantalla |
| `LanguageSelector` | Elegir el idioma; uno por pantalla, junto al de tema |
| `Button` `primary` | La acción principal de cada formulario |
| `Button` `secondary` | Alternativa del mismo nivel, como cancelar |
| `Button` `ghost` | Acciones de fila o poco frecuentes |
| `Button` `danger` | Último paso de un borrado, nunca el primero |
| `TextField`, `SelectField` | Campos con etiqueta, ayuda y error |
| `LoadingState`, `EmptyState`, `ErrorState` | Espera, ausencia de datos y fallo; no son intercambiables |
| `MovementIcon` | Identificar el tipo de movimiento; siempre junto a su nombre |
| `Money` | Monto de un movimiento, con signo y color; recibe el texto ya formateado con `lib/format.ts` |
| `BudgetProgress` | Avance de un presupuesto; la barra es visual y los montos siguen siendo los del backend |
| `BalanceDiagram` | Dos pilas de monedas proporcionales a ingresos y gastos, con la marca en el centro; siempre junto a las cifras |
| `Mark` | Marca del producto y del asistente: burbuja de chat con signo de dinero; el signo palpita mientras piensa |

### Asistente (`chat.tsx`)

Solo presentan datos: el estado, las llamadas y los mensajes de error son de la
pantalla que los usa (`/assistant`).

| Componente | Cuándo usarlo |
|---|---|
| `ChatWelcome` | Conversación vacía; entrega la sugerencia elegida |
| `ChatThread` | Contenedor de los mensajes; anuncia los nuevos |
| `ChatMessage` | La persona, en un bloque invertido; el asistente, en texto grande sin caja. La persona, texto plano; el asistente, Markdown con tablas y sin HTML, enlaces ni imágenes (`markdown.tsx`) |
| `ChatThinking` | Mientras el turno está en curso |
| `ActionCard` | Acción propuesta: `pending`, `confirming`, `confirmed`, `expired` o `error`, con sus datos como lista de etiqueta y valor |
| `ChatComposer` | Escribir y enviar; durante la espera se puede redactar, pero no enviar |

Reglas de uso:

- `ActionCard` muestra "Confirmar" o "Reintentar" solo si recibe `onConfirm`. Se omite
  cuando no se puede confirmar (nombre sin resolver o acción desconocida, con `warning`)
  o cuando reintentar no sirve (404 o 422).
- Un 409 al reintentar significa que la acción ya se había confirmado: se muestra
  como `confirmed` con `alreadyConfirmed`.
- Enter envía y Mayús+Enter agrega una línea; la pantalla desplaza hasta el final y deja
  el foco en la tarjeta tras confirmar, o en el campo tras enviar o descartar.

## Antes de agregar algo

- Revisar si ya existe un componente o una clase que lo resuelva.
- Comprobar ambos temas, 375 px de ancho, teclado y contraste AA.
- Escribir cada texto en `es.ts` (español latino neutro) y en `en.ts`, y revisar ambos
  idiomas a 375 px.
