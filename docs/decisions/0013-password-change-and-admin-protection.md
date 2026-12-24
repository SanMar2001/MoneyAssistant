# ADR-0013: Cambio de contraseña, cierre de sesiones y protección del admin

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Project owner
- **Relates to:** ADR-0001, ADR-0004, ADR-0011, KI-BE-003, KI-BE-009, BE-ADM-01

> Aceptado el 2026-12-23 e implementado el 2026-12-24 (migración `f3a7c1e85d29`), con los
> [criterios de salida](#criterios-de-salida) verificados. El detalle está en
> [status.md](../status.md). "Contexto" describe el código anterior. El alcance está en
> [Decisiones del propietario](#decisiones-del-propietario-2026-12-23).

## Contexto

Verificado en el código actual:

1. Nadie puede cambiar una contraseña: no hay ruta ni comando.
2. `DELETE /users/{id}` puede desactivar al único admin, incluido el propio.
3. `bootstrap_admin` se niega a crear un admin si ya existe uno, aunque esté
   inactivo. Junto con el punto 2, el bloqueo solo se corrige en la base de datos.
4. El JWT lleva solo `sub` y `exp`, y no se puede revocar (ADR-0004). Cambiar una
   contraseña no cerraría las sesiones abiertas.
5. La contraseña exige mínimo 8 caracteres y no tiene máximo.

## Decisión

### 1. Cambio de la contraseña propia

- `POST /users/me/password`, autenticado, para cualquier rol. Cuerpo:
  `current_password` y `new_password`. Actúa solo sobre la persona del token; no
  recibe identificadores.
- Respuestas: 200 con un token nuevo (`TokenResponse`); 400 si la contraseña actual
  no coincide; 422 si la nueva no cumple las reglas; 401 sin sesión válida.
- La contraseña actual incorrecta no usa 401, porque el frontend interpreta 401 como
  sesión vencida y borra la cookie.

### 2. Reglas de contraseña

- De 8 a 128 caracteres y no solo espacios.
- Aplican al crear usuarios, en el bootstrap, al cambiar y al recuperar. El inicio de
  sesión no cambia, así que las contraseñas actuales siguen funcionando.

### 3. Cierre de las demás sesiones

- Columna `users.token_version` (`INTEGER NOT NULL DEFAULT 0`), con una migración
  nueva.
- El token incluye esa versión en el claim `ver`. En cada petición, si no coincide con
  la del usuario, se responde 401. Un token sin `ver` cuenta como 0, por lo que
  desplegar el cambio no cierra sesiones.
- Cambiar o recuperar la contraseña aumenta la versión. La sesión que hace el cambio
  recibe el token nuevo y sigue abierta.
- Esto amplía ADR-0004. Cerrar sesión sigue borrando solo la cookie de ese navegador.

### 4. Protección del último admin

- `DELETE /users/{id}` responde 409 si el destino es el único admin activo. La
  comprobación y la desactivación ocurren en la misma transacción, con las filas de
  admin bloqueadas, para que dos peticiones simultáneas no dejen cero admins.

### 5. Recuperación por CLI

- `python -m backend.cli.reset_password --email <correo>` pide la contraseña nueva dos
  veces sin mostrarla, reactiva la cuenta y aumenta la versión de sesión. Sirve para
  cualquier cuenta.
- No acepta la contraseña como argumento, para que no quede en el historial (ver
  KI-BE-005) y no se expone por HTTP. Quien puede ejecutarlo ya tiene acceso al
  servidor y a la base de datos.
- `bootstrap_admin` no cambia: un admin inactivo se recupera con este comando.

### 6. Interfaz

- Pantalla `/password` ("Contraseña" / "Password") con contraseña actual, nueva y
  confirmación. Se llega desde un enlace junto a "Cerrar sesión"; no es un sexto
  destino de la navegación (ADR-0011). Se evita "Cuenta" como nombre porque "Cuentas"
  ya significa las cuentas de dinero.
- Route Handler same-origin que valida `Origin`, llama al backend y reemplaza la cookie
  con el token nuevo. El navegador no ve el token (ADR-0004).
- Textos en español e inglés.

## Fuera de alcance

Pantalla "Usuarios", reactivar o restablecer por HTTP, cambiar roles, recuperación por
correo, registro público, refresh tokens, revocar al cerrar sesión y límite de intentos por dirección IP.

## Alternativas consideradas

- **Dejar vigentes los tokens antiguos:** evita la migración, pero quien robó un token
  conserva el acceso después del cambio.
- **Guardar la fecha del último cambio y compararla con la emisión del token:** exige
  agregar `iat` y comparar tiempos con precisión de segundos. Un entero es exacto.
- **Guardar las sesiones en el servidor:** permite cerrar una sesión concreta, pero es
  mucho más de lo que se necesita.
- **Pantalla completa de administración:** se pospone hasta que la use más gente.

## Consecuencias

- Se cierran KI-BE-003 y KI-BE-009.
- La verificación no agrega consultas: cada petición ya carga el usuario.
- El cambio de contraseña no tiene límite de intentos: quien tenga una sesión abierta
  puede probar contraseñas actuales. Es un riesgo aceptado de esta fase.
- Restablecer la contraseña de otra persona requiere acceso al servidor.

## Criterios de salida

- Backend: cambio correcto; contraseña actual incorrecta (400); reglas (422); el token
  anterior recibe 401 y el nuevo funciona; un token sin `ver` sigue siendo válido antes
  del primer cambio; no se puede desactivar al último admin (409); el comando reactiva y
  restablece; migración con upgrade y downgrade probados.
- Frontend: validación local, errores distintos, cookie reemplazada, `Origin` ajeno
  rechazado y el token ausente de la respuesta.
- Tests, Ruff, lint y build en verde, y recorrido en navegador con backend real.

## Decisiones del propietario (2026-12-23)

1. Alcance reducido: proteger al último admin y cambiar la contraseña propia.
2. Cambiar la contraseña cierra las demás sesiones.
3. La recuperación es un comando del servidor.
4. Las contraseñas nuevas tienen de 8 a 128 caracteres.

## Enmienda (2026-12-24): bloqueo del inicio de sesión

- Tres contraseñas incorrectas seguidas bloquean la cuenta durante 5 minutos (columnas
  `users.failed_login_attempts` y `users.locked_until`, migración `a9d4e7b20c61`). Un
  inicio correcto reinicia la cuenta de fallos.
- Una cuenta bloqueada responde el mismo 401 que una contraseña incorrecta, para no
  revelar qué correos existen. El mensaje del frontend informa la regla.
- El comando de recuperación también quita el bloqueo. Las sesiones abiertas no se ven
  afectadas.
- Riesgo aceptado: quien conozca un correo puede bloquear esa cuenta repetidamente,
  incluida la del único admin.
