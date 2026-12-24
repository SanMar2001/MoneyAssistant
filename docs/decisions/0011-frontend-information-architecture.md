# ADR-0011: Reorganización de la navegación y soporte de backend para la interfaz

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Project owner
- **Relates to:** ADR-0004, ADR-0005, ADR-0006, ADR-0009, ADR-0010, F6

> Aceptado el 2026-12-23. La fase 1 quedó completa el 2026-12-23: navegación y
> subnavegación (sección 1), idioma (ver la
> [enmienda](#enmienda-2026-12-23-interfaz-bilingüe)) y tema (sección 3). La fase 2 y F6
> (con el destino Asistente) también están completas, igual que las fases 3, 4 y 5 (2026-12-24). La sección "Contexto" describe el código anterior a la fase 1.

## Contexto

MoneyAssistant busca que una persona registre, organice, entienda y consulte su
actividad financiera con una interfaz convencional y un asistente. La siguiente
fase es F6 (interfaz del asistente), que agrega un destino más a la navegación.

### Estado actual (implementado)

La navegación tiene seis destinos del mismo nivel, en el orden en que se
construyeron: `Profile` (`/`), `Accounts`, `Categories`, `Movements`, `Budgets` y
`Recurring`. Con F6 serían siete.

Problemas verificados en el código:

1. **La navegación no refleja el uso.** `Profile` abre el resumen financiero, no
   un perfil. Categorías, que se configura pocas veces, pesa lo mismo que
   Movimientos. Los recurrentes solo existen para generar movimientos, pero están
   separados de ellos.
2. **La navegación se desborda en móvil.** La lista de `AppNav` no permite salto
   de línea: mide 519 px y, en un ancho de 375 px, todas las pantallas privadas
   tienen desplazamiento horizontal (535 px). ADR-0005 exige que no lo haya.
3. **El modo oscuro está incompleto.** Los componentes usan variantes `dark:`,
   pero `<body>` no define fondo ni color de texto. Con el sistema en modo oscuro,
   la página queda blanca, con campos negros y texto secundario gris claro de bajo
   contraste.
4. **El idioma es mixto.** El resumen está en español; el resto está en inglés.
   El backend ya redacta en español las propuestas del asistente.
5. **Movimientos no escala.** `GET /movements/` devuelve todo el historial y los
   filtros corren en el navegador. El formulario y los filtros van antes de la
   lista: con 60 movimientos sintéticos, a 375 px, la lista empieza a unos
   1.350 px y la página supera los 9.000 px.
6. **El resumen no muestra cuánto dinero hay.** Los saldos solo se ven en Cuentas,
   aunque el backend ya los entrega.
7. **Los recurrentes vencidos no se avisan.** La generación es explícita
   (ADR-0009). Si se olvida, el resumen y los presupuestos quedan incompletos sin
   ninguna señal.
8. **Los tiempos de espera no sirven para el asistente.** El cliente del frontend
   corta a los 10 s. En el backend, el límite de 60 s es por llamada al modelo, y
   un turno admite hasta cinco llamadas (cuatro rondas de herramientas y la
   respuesta final): unos 300 s en el peor caso, sin límite total. Las pruebas de
   ADR-0010 midieron entre 2 y 19 s por llamada.

## Decisión

### 1. Navegación: cinco destinos y una subnavegación

| Actual | Propuesta | Ruta | Cambio |
|---|---|---|---|
| Profile | **Inicio** | `/` | Cambia el nombre; suma saldos por cuenta |
| Movements | **Movimientos** | `/movements` | Sube al segundo lugar; agrupa las dos siguientes |
| Recurring | Movimientos › **Recurrentes** | `/recurring-movements` | Pasa a la subnavegación |
| Categories | Movimientos › **Categorías** | `/categories` | Pasa a la subnavegación |
| Budgets | **Presupuestos** | `/budgets` | Queda como destino propio; vista por mes |
| Accounts | **Cuentas** | `/accounts` | Sin cambio de contenido |
| (no existe) | **Asistente** | `/assistant` | Destino nuevo, entregado por F6 |

- Las rutas no cambian: no hacen falta redirecciones ni mover carpetas.
- La subnavegación es una lista de enlaces visible en las tres pantallas de
  Movimientos, con `aria-label` propio y `aria-current="page"`. El destino
  principal se marca como sección activa en las tres.
- Categorías también se usa en Presupuestos. Se conservan los enlaces directos
  que ya aparecen cuando faltan categorías.
- La lista principal permite salto de línea. Reducir de siete a cinco destinos no
  basta por sí solo para evitar el desbordamiento a 375 px.

### 2. Contenido de las pantallas

- **Inicio:** mantiene el alcance de ADR-0006 y agrega los saldos por cuenta que
  devuelve `GET /accounts/`, rotulados como saldos actuales porque no dependen del
  mes elegido. No suma saldos en el navegador. Incluye un enlace para registrar un
  movimiento. Un fallo al cargar cuentas no oculta el resumen. No muestra un saldo
  total.
- **Movimientos:** muestra un mes a la vez, el actual por defecto, con el mes y los
  filtros en la URL. Los filtros van en un `<details>` nativo para acercar la lista
  al formulario. Los movimientos generados por una plantilla se identifican con
  `recurring_movement_id`, que el backend ya devuelve y el tipo del frontend omite.
  El formulario empieza en "Gasto".
- **Presupuestos:** muestra un mes a la vez con la misma navegación que Inicio.
- **Asistente:** pantalla propia, no un panel flotante. Muestra la respuesta con formato
  Markdown, incluidas tablas, sin HTML, enlaces ni imágenes (cambio pedido por el
  propietario el 2026-12-23; antes era solo texto plano), el
  resumen y el vencimiento de la acción propuesta, y botones para confirmar o
  descartar. Descartar solo la oculta; el backend la deja vencer.

### 3. Idioma y tema

- *(Reemplazado por la [enmienda](#enmienda-2026-12-23-interfaz-bilingüe).)* Toda la
  interfaz en español latino neutro, con `lang="es"` en el documento. No se
  agrega una biblioteca de traducción porque hay un solo idioma.
- `<body>` define fondo, color de texto y esquema de color para ambos temas, con
  los tokens del sistema de diseño (ADR-0012).

### 4. Cambios de backend necesarios

Ninguno requiere migración ni dependencias nuevas. Todos conservan el filtro por
propietario.

| ID | Cambio | Motivo | Relación con F6 |
|---|---|---|---|
| A | Límite total por turno en `POST /assistant/chat` (por ejemplo, `AI_TURN_TIMEOUT_SECONDS`, 120 s), que responde 504 sin guardar la acción | Hoy el peor caso ronda 300 s | Antes de F6 |
| B | `GET /movements/` acepta `date_from`, `date_to`, `type`, `category_id` y `account_id`, todos opcionales | Hoy no acepta ningún parámetro | Independiente |
| C | `GET /budgets/` acepta `period` opcional | Hoy devuelve todos los meses | Independiente |
| D | `GET /recurring-movements/due`: consulta de solo lectura con la cantidad de recurrentes vencidos sin generar | Antes solo se sabía al generarlos | Independiente |

- **B:** sin parámetros, la respuesta es la actual. El rango es inclusivo y, si
  está invertido, devuelve 422, igual que `/movements/summary`. `account_id`
  incluye transferencias donde la cuenta es origen o destino. Un identificador
  ajeno o desconocido devuelve una lista vacía, sin revelar si existe. La
  herramienta `list_movements` del asistente reutiliza el filtro por fechas, en
  lugar de cargar todo el historial.
- **B, sin paginación:** un mes personal es un conjunto acotado. Se agregará si un
  mes real resulta lento o difícil de recorrer.
- **D:** no escribe datos, por lo que respeta ADR-0009. Debe compartir el cálculo
  de fechas con la generación para que ambos números coincidan.

El frontend necesita, además, un tiempo de espera configurable por llamada. El chat
usa uno algo mayor que el límite A (por ejemplo, 130 s); las demás llamadas siguen
en 10 s.

### 5. Reglas para F6 derivadas del contrato actual

- El backend acepta hasta 40 mensajes de 4.000 caracteres, pero no limita el largo
  de sus respuestas. El frontend debe recortar el historial que reenvía; de lo
  contrario, una respuesta larga haría fallar el turno siguiente con 422.
- Si la confirmación agota el tiempo o pierde la red, el resultado es incierto. Se
  puede reintentar sin duplicar: 409 significa que la acción ya se había
  confirmado. No se debe presentar como un fallo del registro.
- 404, 409, 410, 422, 502, 503 y 504 tienen mensajes distintos.
- La conversación vive en la memoria de la pantalla y se pierde al salir o al
  vencer la sesión. ADR-0010 dejó fuera la persistencia.

## Alternativas consideradas

- **Agregar "Asistente" como séptima pestaña y no tocar nada más:** es lo más
  barato y F6 funcionaría. Se descarta como recomendación porque agrava el
  desbordamiento y mantiene al mismo nivel tareas diarias y de configuración.
- **Unir Movimientos, Recurrentes y Categorías en una sola página:** se descarta;
  la pantalla de Movimientos ya es larga y tiene formularios propios.
- **Crear una sección "Configuración" con Categorías y Cuentas:** se descarta;
  Cuentas muestra saldos e historial, que son información de consulta.
- **Unir Presupuestos con Inicio:** se descarta; Inicio ya muestra el avance del
  mes y mezclar la edición lo alargaría.
- **Asistente como panel flotante en todas las pantallas:** se pospone; exige
  manejo de foco, espacio en móvil y estado compartido antes de saber cómo se usa.
- **Paginación en `GET /movements/` desde ahora:** se pospone; obliga a cambiar el
  formato de la respuesta sin una necesidad demostrada.
- **Subir a 300 s el tiempo de espera del frontend en vez del cambio A:** evita
  tocar el backend, pero permite esperas de cinco minutos.

## Consecuencias

- Las tareas frecuentes quedan primero y el asistente entra sin saturar el menú.
- Categorías y Recurrentes quedan a un clic más desde otras secciones.
- Traducir la interfaz obliga a actualizar muchas pruebas que buscan textos en
  inglés. Conviene hacerlo en un cambio separado, sin mezclar comportamiento.
- Mostrar un mes a la vez cambia la vista actual de todo el historial. Un rango de
  fechas más amplio sigue disponible en los filtros.
- Si se acepta, este ADR amplía el alcance de ADR-0006 (saldos en Inicio). El resto
  de ADR-0006 y todo ADR-0009 siguen vigentes.
- Durante un turno del asistente, el backend mantiene abierta la sesión de base de
  datos mientras espera al modelo. El límite A acota ese tiempo, pero no lo elimina.

## Plan por fases

Cada fase se cierra por separado, con pruebas, lint y build en verde en lo que toque.

| Fase | Alcance | Criterios de salida | Relación con F6 |
|---|---|---|---|
| **1. Base visual y navegación** | Español, `lang`, tema oscuro, nombres, orden y subnavegación | Sin textos en inglés en la interfaz; sin desplazamiento horizontal a 375 px en todas las rutas; ambos temas revisados en navegador; una sola página actual marcada | Antes |
| **2. Tiempos del asistente** | Cambio A y tiempo de espera por llamada en el frontend | Prueba de turno que excede el límite → 504 sin acción guardada; las demás llamadas siguen en 10 s | Antes |
| **F6. Asistente** | Pantalla `/assistant` y sus Route Handlers, según ADR-0010 y la sección 5 | Los del roadmap, más recorte de historial, reintento tras confirmación incierta y recorrido real con el modelo local | — |
| **3. Movimientos por mes** | Cambio B, mes y filtros en la URL, marca de recurrente | Pruebas de cada filtro, rango invertido y aislamiento entre propietarios; sin parámetros no cambia la respuesta; el navegador ya no recibe todo el historial | Después |
| **4. Inicio y Presupuestos** | Saldos por cuenta en Inicio; cambio C y vista mensual | Saldos idénticos a los del backend; fallo de cuentas aislado; pruebas de `period` | Después |
| **5. Aviso de recurrentes** | Cambio D y aviso en Inicio | El número coincide con lo que genera la acción; consultar no escribe datos | Después |

Las fases 3 y 4 no dependen de F6 y pueden adelantarse.

**Estado:** fases 1 y 2 y F6 completas (2026-12-23) y fases 3, 4 y 5 completas (2026-12-24).
En la fase 5, el aviso solo enlaza a Recurrentes: generar sigue siendo una acción explícita
en esa pantalla (ADR-0009). En la fase 2,
el límite es `AI_TURN_TIMEOUT_SECONDS` (120 s por defecto y como máximo) y el cliente del
backend espera 130 s en `sendAssistantMessage` y 10 s en las demás llamadas. En las tres pantallas
de Movimientos, la subnavegación marca la página actual con `aria-current="page"` y el
destino principal se marca como sección activa con `aria-current="true"`.

## Decisiones del propietario (2026-12-23)

1. Se aprueba la navegación de cinco destinos.
2. Toda la interfaz pasa a español latino neutro. *(Reemplazada por la enmienda: español
   e inglés.)*
3. Inicio muestra solo los saldos por cuenta, sin total.
4. Movimientos abre en el mes actual.
5. El formulario de movimientos empieza en "Gasto".
6. Escribir montos como se muestran (`1.555.455,00`) queda para después; se sigue
   aceptando solo punto decimal.
7. El aviso de recurrentes vencidos (cambio D y fase 5) queda para después. *(Retomado e
   implementado el 2026-12-24.)*
8. En la primera versión de F6 se acepta perder la conversación al cambiar de
   pantalla.
9. El turno del asistente tiene un máximo de 120 s.

## Enmienda (2026-12-23): interfaz bilingüe

El propietario pidió tener la interfaz en español y en inglés, como versiones
independientes. Esto reemplaza "toda la interfaz en español" y "no se agrega una
biblioteca de traducción porque hay un solo idioma" (sección 3 y decisión 2). También
cambia el criterio de salida de la fase 1: ninguna de las dos versiones mezcla idiomas.

- **Textos:** cada idioma tiene su archivo, `frontend/src/lib/i18n/es.ts` y `en.ts`.
  TypeScript exige las mismas claves en ambos.
- **Sin biblioteca:** dos idiomas y pocos plurales se resuelven con objetos y funciones.
  Conviene revisarlo si se agregan idiomas con reglas de plural más complejas.
- **Elección:** un selector Español/English junto al de tema, también en el inicio de
  sesión. Se guarda por navegador durante un año en la cookie `ma_locale`, que no es
  sensible. Sin cookie, la interfaz sale en español; no se usa el idioma del navegador.
- **Rutas:** no cambian y no llevan prefijo de idioma.
- **Cambio en vivo:** se conserva lo escrito en los formularios, y los errores visibles
  también se traducen, porque el estado guarda códigos y no textos.
- **Fechas y montos:** los meses y las fechas siguen el idioma. Los montos conservan el
  formato colombiano en ambos.
- **Sin traducir:** la marca y los datos de la persona, incluida la cuenta "Efectivo"
  que crea el backend.

### Resumen de la acción propuesta (decisión del propietario, 2026-12-23)

El backend redacta en español el `summary` de las acciones propuestas. F6 no lo muestra:
el frontend arma el resumen a partir de `action` y `arguments`, en el idioma elegido, y el
backend no cambia.

- La tarjeta muestra todo lo que se va a escribir: tipo, monto, categoría, cuenta, fecha y
  descripción (o "Sin descripción"). Los montos usan `lib/format.ts`.
- Si la categoría o la cuenta no se pueden traducir a un nombre, se muestra el
  identificador recibido y no se ofrece confirmar: la persona no puede aprobar algo que no
  reconoce. Al llegar una propuesta, la pantalla vuelve a cargar los nombres.
- Si llega una acción desconocida, o datos que la pantalla no sabe leer (por ejemplo, un
  campo nuevo), se muestran el nombre de la acción y todos los argumentos tal como llegaron,
  sin botón de confirmar. Descartar sigue disponible.

Otras decisiones de F6:

- Enter envía y Mayús+Enter agrega una línea. Una sugerencia solo llena el campo.
- Tras un resultado incierto (red, tiempo agotado o error del servidor) se ofrece
  reintentar; 409 se muestra como confirmado. Con 404 o 422 no se ofrece, y 410 marca la
  propuesta como vencida. El vencimiento lo decide el backend, no el reloj del navegador.
- Después de confirmar, el foco queda en la tarjeta; después de enviar o descartar, en el
  campo de texto.
- Un mensaje que no obtuvo respuesta se puede reintentar y, si la persona escribe otro, no
  se reenvía en el historial.
