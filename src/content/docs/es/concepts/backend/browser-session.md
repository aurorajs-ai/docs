---
title: Sesión de navegador
description: Por qué la aplicación web no guarda ningún token OAuth — el backend custodia los tokens, el navegador solo tiene una cookie HttpOnly, y cómo funcionan la renovación, la impersonación, la caducidad y el cierre de sesión.
---

## Por qué existe

Una single-page app que recibe sus tokens tiene que guardarlos donde su propio JavaScript pueda leerlos. Entonces también puede leerlos cualquier otro script de la página: basta un script inyectado o una dependencia comprometida para copiar un refresh token y usarlo desde otra máquina, mucho después de que el usuario cierre la pestaña.

La sesión de navegador elimina lo que merece la pena robar. El cliente OAuth es el backend de la aplicación: pide los tokens, los guarda y los usa. El navegador solo tiene una cookie que ningún script puede leer. Es el patrón **Backend-for-Frontend (BFF)**, un backend al servicio de su propio frontend, y funciona igual en modo `local-provider` y en modo `aurora-hub`.

Solo la usa la aplicación web. La aplicación móvil, los clientes MCP y las integraciones siguen enviando `Authorization: Bearer`.

## Cómo funciona

```mermaid
sequenceDiagram
  participant Browser as Navegador
  participant API as Backend propio (BFF)
  participant Issuer as Emisor
  Browser->>API: GET /auth/login
  API-->>Browser: 302 a /authorize (challenge PKCE, state) y cookie de login
  Browser->>Issuer: inicio de sesión
  Issuer-->>Browser: 302 al callback (code, state)
  Browser->>API: POST /auth/token (code, state)
  API->>Issuer: canjea el código (client secret, verifier PKCE)
  Issuer-->>API: access token y refresh token
  API-->>Browser: cookie de sesión y estado de la sesión, sin tokens
```

El emisor es quien firma los tokens: en modo `local-provider`, el mismo backend; en modo `aurora-hub`, el hub. Una cookie de login de cinco minutos ata el `state` al navegador que empezó el inicio de sesión, así que se rechaza un código obtenido en otro navegador.

### Qué guarda cada lado

| Dónde | Qué |
| --- | --- |
| Navegador | Una cookie con un identificador aleatorio de 256 bits y, en memoria, el estado de la sesión: cuenta, actor, clave de identidad y caducidad |
| Tabla `o_auth_browser_session` | El SHA-256 del identificador y los tokens cifrados con el par de claves de la aplicación |

La cookie es `HttpOnly`, `Secure` y `SameSite=Strict`, no lleva `Domain` y se llama `__Host-Http-aurora-session-<código de la aplicación>`. Con `OAUTH_BROWSER_SESSION_COOKIE_SECURE=false`, pensado para HTTP plano, pierde `Secure` y el prefijo. `pnpm dev` define ese valor por ti.

### Qué protege una petición

El navegador adjunta las cookies por su cuenta, así que la cookie sola no basta. Una petición que usa la sesión debe llevar también la cabecera `X-Aurora-Session` con la **clave de identidad** actual, un valor aleatorio que indica con qué identidad está trabajando la pantalla. Si la petición lleva `Origin`, este debe estar en `APP_CORS_ORIGIN`.

| Respuesta | Significado | Qué hace la aplicación web |
| --- | --- | --- |
| `401 invalid_token` | La sesión terminó | Muestra un aviso y va al inicio de sesión |
| `403` | Falta la cabecera o el origen no está permitido | Lo trata como un error corriente: falla la configuración o el cliente |
| `409 session_identity_changed` | La identidad cambió en otra pestaña, o caducó una impersonación | Carga la nueva identidad y no repite la operación |
| `503 session_unavailable` | El emisor no responde y hay que renovar el token | Muestra un aviso y conserva la sesión |

Una petición con cabecera `Authorization` no usa nunca la cookie, sea válida o no esa cabecera.

### Los endpoints

| Endpoint | Qué hace |
| --- | --- |
| `GET /auth/login` | Empieza el inicio de sesión: redirige al emisor |
| `POST /auth/token` | Canjea el código, fija la cookie y devuelve el estado de la sesión |
| `GET /auth/session` | Devuelve el estado de la sesión |
| `POST /auth/impersonation`, `DELETE /auth/impersonation` | Empiezan y terminan una [impersonación](../account-impersonation/) |
| `POST /auth/logout` | Termina la sesión y revoca su refresh token |
| `GET /auth/logout` | Termina la sesión del emisor, mediante una redirección |

Ninguno devuelve un token.

### Renovación y duración

El backend renueva el access token cuando le quedan 30 segundos o menos, antes de ejecutar la operación, así que el cliente nunca repite una petición. Si llegan varias a la vez, una renueva y las demás esperan, también entre varias instancias. Si el emisor rechaza el refresh token, la sesión termina.

Una sesión dura `OAUTH_BROWSER_SESSION_TTL_SECONDS` desde el inicio de sesión, 12 horas por defecto. Es un máximo absoluto: ni la actividad, ni la renovación, ni una impersonación lo alargan. No hay cierre por inactividad. Un proceso diario borra las filas caducadas.

### Qué termina una sesión antes de tiempo

Desactivar la cuenta, cambiar su contraseña o borrar su usuario termina sus sesiones de navegador en la misma petición. Si una sesión está impersonando a la cuenta afectada, vuelve a su operador. Un satélite no ve ese cambio en el hub: su sesión termina cuando el hub rechaza la siguiente renovación.

### En el frontend

`SessionStore` contiene el estado, en memoria. `AuthenticationService` contiene las acciones: `signIn`, `signOut`, `check`, `impersonate`, `stopImpersonation` y los flujos de contraseña. Un componente que necesita ambas cosas inyecta los dos. Si el cierre de sesión no llega al backend, la sesión puede seguir viva: la página lo dice y ofrece reintentarlo.

## Cuándo aplica

- Ves la cookie `__Host-Http-aurora-session-…` o la cabecera `X-Aurora-Session` en las herramientas del navegador.
- Una petición responde `403`, `409 session_identity_changed` o `503 session_unavailable`.
- Escribes un cliente que llama a la API: desde la aplicación web usa la sesión; desde cualquier otro sitio envía Bearer.
- Actualizas un proyecto cuyo frontend guardaba tokens: consulta [Actualizar a la sesión de navegador](../../../guides/backend/upgrade-to-the-browser-session/).

## Concesiones y límites

- **Evita el robo de credenciales, no todos los ataques.** Un script malicioso todavía puede actuar como el usuario mientras la página está abierta. Lo que no puede es llevarse la sesión.
- **El frontend y su propio backend deben ser *same-site***: el mismo dominio registrable y el mismo esquema. `app.example.com` y `api.example.com` funcionan; dos dominios sin relación, no. El hub puede estar en cualquier dominio.
- **El par de claves también cifra las sesiones, incluso en los satélites.** Si lo cambias, terminan todas.
- **Cada petición lee la fila de la sesión y descifra un token.** Es el precio de una sesión que se puede revocar.
- **Un hub caído no termina las sesiones de los satélites.** Funcionan hasta que hay que renovar el access token, y entonces responden `503`.
- **El verifier de PKCE está en memoria.** Con varias instancias, el comienzo y el callback de un mismo inicio de sesión deben llegar a la misma. La sesión está en la base de datos y no tiene ese límite.

## Relacionado

- [Estrategias de autenticación](../authentication-strategies/) — quién emite los tokens y cómo se revocan.
- [Impersonación de cuentas](../account-impersonation/) — cómo una sesión cambia de identidad y vuelve.
- [Actualizar a la sesión de navegador](../../../guides/backend/upgrade-to-the-browser-session/) — los pasos para un proyecto instalado.
