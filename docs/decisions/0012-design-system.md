# ADR-0012: Sistema de diseño monocromo, selector de tema y componentes del asistente

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Project owner
- **Relates to:** ADR-0003, ADR-0004, ADR-0005, ADR-0010, ADR-0011, F6

> Aceptado por el propietario el 2026-12-23.

## Contexto

ADR-0005 creó componentes propios sobre los valores predeterminados de Tailwind y
dejó los tokens para cuando hicieran falta un segundo tema o una identidad visual.
Ese momento llegó:

- El modo oscuro estaba incompleto: `<body>` no definía fondo ni color de texto.
- La navegación se desbordaba a 375 px, contra lo que exige ADR-0005.
- Los mismos colores se repetían en cada pantalla, en pares claro y oscuro.
- F6 necesita piezas de conversación que ADR-0005 no contempla.
- El propietario pidió una interfaz sencilla, atractiva, futurista y minimalista.

### Cambio de dirección (2026-12-23)

La primera propuesta usaba tinta azulada, azul cobalto, tarjetas redondeadas y un
brillo reservado para el asistente. El propietario la descartó porque se veía
generada por IA. Eligió como referencia un
[sitio monocromo](https://recent.design/i/m3vqhz2-x-advertising) y pidió poder
cambiar entre modo claro y oscuro con una transición. De la referencia se toma el
lenguaje visual, no la marca, los textos ni la tipografía.

## Decisión

1. **Tokens en CSS.** `globals.css` define color, tipografía y movimiento con
   `@theme` de Tailwind. Cada color declara ambos temas una vez con `light-dark()`.
2. **Dirección visual monocroma.** Blanco, negro y gris; bloques rectos, botones en
   píldora, líneas finas, títulos a dos tonos y dibujos de trazo fino. Una sombra
   suave da profundidad y las animaciones de entrada son breves, ocurren una sola
   vez y se desactivan con `prefers-reduced-motion`. Sin degradados.
3. **Color solo con significado:** ingreso, gasto y error. Siempre va con signo,
   ícono o texto. El gasto no usa el color de error.
4. **Selector de tema: Sistema, Claro y Oscuro.** También está en el inicio de
   sesión. Guarda la elección en la cookie `ma_theme`, que el servidor lee para
   escribir `data-theme` en `<html>`. No hay destello inicial ni scripts en línea. El
   cambio se anima con View Transitions y respeta `prefers-reduced-motion`.
5. **Menú lateral desde 1024 px.** En pantallas menores queda arriba. Conserva el
   orden y las rutas; los nombres están traducidos y la reorganización sigue en
   ADR-0011.
6. **Tipografía propia.** Hanken Grotesk variable (35 KB, licencia OFL) se guarda en
   el repositorio y se carga con `next/font/local`. No usa CDN, no descarga nada al
   compilar y cumple `font-src 'self'`.
7. **El asistente se distingue por su marca y la tipografía.** La marca es una
   burbuja de chat con signo de dinero, y el resumen compara ingresos y gastos con
   dos pilas de monedas. Los componentes solo
   presentan datos y muestran la salida del modelo como
   Markdown sin HTML, enlaces ni imágenes (antes solo texto plano; cambiado el
   2026-12-23, con `react-markdown` y `remark-gfm` como dependencias). Una propuesta
   lleva borde punteado hasta que se registra.
8. **Sin dependencias nuevas**, salvo las dos de Markdown del punto 7.

La referencia de uso es [design-system.md](../design-system.md).

### Qué reemplaza de ADR-0005

| ADR-0005 | Con este ADR |
|---|---|
| Punto 1: tema predeterminado, sin capa de tokens | Reemplazado por los tokens |
| Punto 2: `Page` con `max-w-2xl` | Pasa a `max-w-4xl` |
| Punto 2: variantes `primary` y `secondary` de `Button` | Se agregan `ghost` y `danger` |
| Punto 5: encabezado con salto de línea | Menú lateral en escritorio; arriba, con salto de línea, en el resto |
| Consecuencias: variantes `dark:` y sin selector de tema | Reemplazadas por `light-dark()` y `ThemeSelector` |

Siguen vigentes los componentes locales sin biblioteca externa, las regiones
semánticas del shell y las reglas de accesibilidad.

## Alternativas consideradas

- **Mantener la primera propuesta con otros colores:** el problema era el lenguaje
  completo (brillos, orbe, tarjetas), no el tono.
- **Guardar el tema en `localStorage`:** el servidor no puede leerlo; evitar el
  destello exigiría un script en línea.
- **Un botón de dos estados:** es más simple, pero quita la opción de seguir al
  sistema.
- **Biblioteca de componentes o de temas:** agrega dependencias para algo que la
  plataforma ya resuelve.
- **`next/font/google`:** descarga la fuente al compilar.
- **Menú desplegable en móvil:** ocupa menos, pero esconde seis destinos que caben
  en dos líneas.

## Consecuencias

- Cambiar un color se hace en un solo archivo.
- Leer la cookie en el layout raíz hace que `/login` y la página de error 404 se
  generen en cada solicitud. Antes eran estáticas.
- El tema se guarda por navegador, no en la cuenta. No es un dato sensible.
- En navegadores sin View Transitions, el tema cambia sin fundido.
- Las pantallas nuevas usan tokens. Volver a `dark:` o a la paleta de Tailwind rompe
  la coherencia; `src/design-tokens.test.ts` falla si aparece un color fuera de
  `globals.css`. Sombras y animaciones no se verifican de forma automática.
- El repositorio incluye un archivo de fuente y su licencia, que se actualizan a
  mano.
- La interfaz está en español e inglés, sin mezcla, desde la enmienda de ADR-0011.
- Los componentes del asistente no tienen uso hasta F6.

## Verificación (2026-12-23)

- `npm run lint`, `npm test` y `npm run build` en verde.
- Revisión en Chrome con una API simulada y datos sintéticos, en ambos temas, a
  375 px y 1280 px. Sin desplazamiento horizontal entre 320 y 1280 px.
- Selector comprobado en Chrome: fundido, recarga con el tema ya aplicado desde el
  servidor, cambio con las flechas del teclado y regreso a Sistema.
- axe-core sin incumplimientos de WCAG A y AA en las pantallas revisadas. Los
  contrastes de los tokens se calcularon aparte y cumplen AA.
- El propietario revisó la interfaz manualmente en el navegador.
- Pendiente: lector de pantalla, otros navegadores y dispositivos físicos.
