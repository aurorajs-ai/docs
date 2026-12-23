---
title: Estrategias de autenticación
description: Los tres modos de OAUTH_STRATEGY — none, local-provider, aurora-hub — el patrón BFF y cómo fluyen los tokens entre un hub y sus satélites.
---

## Por qué existe

Todo backend de Catalyst resuelve una pregunta al arrancar: **¿quién es la autoridad de identidad?** La respuesta es la variable de entorno `OAUTH_STRATEGY`. Se lee una sola vez en el arranque (`resolveAuthenticationMode`) y queda fija durante toda la vida del proceso — no hay cambio por petición. Tiene tres valores, y cada uno le da al backend un rol distinto.

Un valor ausente o vacío usa `none` por defecto, y un valor no reconocido revienta la app al arrancar con un mensaje que lista las opciones válidas. El default cambió a `none` precisamente para que una instalación nueva arranque sin infraestructura de identidad — pero se registra un aviso prominente hasta que elijas un proveedor real.

## Cómo funciona

| `OAUTH_STRATEGY` | Rol | Qué hace el backend |
| --- | --- | --- |
| `none` | sin autoridad | Cada petición llega como una cuenta anónima sin permisos. Los endpoints que no declaran permiso son públicos. Es un estado de arranque transitorio — no para producción. |
| `local-provider` | **la** autoridad (un hub) | Emite sus propios tokens en `POST /api/o-auth/token` (grants Authorization Code, Refresh Token y Client Credentials) y publica su clave pública en `GET /.well-known/jwks.json` para que otros los verifiquen. |
| `aurora-hub` | un consumidor (un satélite) | No emite nada. Valida los Bearer entrantes contra el JWKS de un hub externo e hidrata la cuenta desde el hub. El login se delega por completo en el hub. |

Un despliegue con una identidad central y varias apps que delegan es simplemente un hub más uno o varios satélites:

```
        ┌─────────────────────────────┐
        │  HUB   OAUTH_STRATEGY =      │   emite tokens, sirve JWKS,
        │        local-provider        │   es dueño del login
        └──────────────┬──────────────┘
                       │ JWKS + iamMeAccount
        ┌──────────────┴──────────────┐
        │              │              │
   ┌────┴────┐    ┌────┴────┐    ┌────┴────┐
   │satélite │    │satélite │    │satélite │   OAUTH_STRATEGY = aurora-hub
   └─────────┘    └─────────┘    └─────────┘   (delegan el login en el hub)
```

### Grants y tipos de cliente

El endpoint de tokens (`POST /api/o-auth/token`, solo con cuerpo `application/x-www-form-urlencoded`) admite tres grants. El grant Password ya no existe: una petición con él recibe `unsupported_grant_type`.

| Grant | Quién lo usa | Notas |
| --- | --- | --- |
| Authorization Code (con PKCE) | El backend de la aplicación web (BFF), la aplicación móvil, un cliente MCP | Código de un solo uso, challenge S256 obligatorio. |
| Refresh Token | Las mismas apps | Rotación en cada uso. |
| Client Credentials | Un llamador máquina a máquina | Solo clientes confidenciales. Autenticación del cliente con HTTP Basic. El token actúa como la única cuenta `SERVICE` activa enlazada al cliente `CLIENT_CREDENTIALS` de la aplicación, y no se emite refresh token. |

Una aplicación declara cómo se autentica en el endpoint de tokens con `tokenEndpointAuthMethod`:

- **`NONE`** es un **cliente público**, como la aplicación móvil o un cliente MCP. Se identifica por su `client_id` (el código de la aplicación) en el cuerpo del formulario y demuestra la posesión con el verifier de PKCE. No guarda ningún secreto.
- **`CLIENT_SECRET_BASIC`** es un **cliente confidencial**, como el backend de la aplicación web, en un hub o en un satélite. Presenta su secreto con HTTP Basic, y el emisor solo guarda un hash bcrypt de él.

Un proyecto nuevo siembra la aplicación `aurora` como cliente confidencial, con el secreto de `OAUTH_APPLICATION_SECRET` y un cliente `AUTHORIZATION_CODE` cuyo redirect es `<OAUTH_SIGN_IN_FRONTEND_URL>/auth/callback`. En modo `local-provider` el backend no arranca sin `OAUTH_APPLICATION_CODE` y `OAUTH_APPLICATION_SECRET`. La aplicación móvil no puede guardar un secreto, así que usa otra aplicación, pública: `aurora-mobile`. Cuando un redirect registrado es una dirección loopback `http` (`localhost`, `127.0.0.1`), el puerto se ignora, así que un servidor de desarrollo en otro puerto sigue coincidiendo; el esquema, el host y la ruta deben seguir siendo iguales.

El endpoint de tokens limita las peticiones por minuto: 5 por IP para los clientes públicos y 120 por `client_id` e IP para los confidenciales, porque un satélite renueva las sesiones de todos sus usuarios desde una sola dirección.

Los tokens de suplantación no salen del endpoint de tokens: consulta [Suplantación de cuentas](../account-impersonation/).

### El inicio de sesión de la aplicación web

La aplicación web inicia sesión con el flujo **Authorization Code con PKCE** de OAuth 2.1, y su backend actúa como **Backend-for-Frontend (BFF)**: es el cliente OAuth confidencial, canjea el código y guarda los tokens. Ni el client secret ni los tokens llegan al navegador. El flujo es el mismo en los dos modos; solo cambia el emisor, es decir, quien firma los tokens.

```
Navegador ──GET /auth/login──▶ backend propio ──302 /authorize?code_challenge,client_id=<app code>,state──▶ EMISOR
                               (guarda el code_verifier por state)
EMISOR (sin sesión) ──302──▶ página de sign-in ──POST /api/o-auth/sign-in──▶ EMISOR (fija la cookie hub_session)
EMISOR ──302 <callback>?code=&state=──▶ Navegador
Navegador ──POST /auth/token {code,state}──▶ backend propio ──POST /token (Basic, code, redirect_uri, verifier)──▶ EMISOR
EMISOR ──{ access_token, refresh_token }──▶ backend propio (los guarda cifrados) ──cookie de sesión──▶ Navegador
```

| Modo | Emisor | Callback |
| --- | --- | --- |
| `local-provider` | El mismo backend | `<OAUTH_SIGN_IN_FRONTEND_URL>/auth/callback` |
| `aurora-hub` | El hub | `OAUTH_REDIRECT_URI`, como `https://app.example.com/callback` |

El paso de sign-in puede requerir dos peticiones: un usuario con autenticación en dos pasos activada recibe primero un desafío y solo obtiene la cookie `hub_session` tras introducir el código. Consulta [Autoservicio de la cuenta](../account-self-service/).

Lo que ocurre después (la cookie, la renovación, la caducidad y el cierre de sesión) está en [Sesión de navegador](../browser-session/).

Dos decisiones lo mantienen seguro:

- **PKCE S256 es obligatorio.** El BFF genera un `code_verifier`, envía al hub solo su `code_challenge` SHA-256 y guarda el verifier en el servidor indexado por `state`. El verifier nunca toca el navegador; el hub rechaza un challenge ausente o `plain`.
- **La sesión del hub es una cookie, no un token en una URL.** Tras el login el hub fija una cookie JWT RS256 `httpOnly` (`hub_session`) para que el usuario no tenga que volver a identificarse en el siguiente `/authorize`. Las credenciales se envían por POST para establecerla — nunca en un query string. Cada cookie nombra una fila `o_auth_session` revocable (ver más abajo), y el sign-in solo se acepta desde un `Origin` permitido.

### Cómo lee la identidad un satélite

En modo `aurora-hub` el satélite no emite nada. En cada petición toma el access token de la sesión de navegador, o de la cabecera `Authorization` de cualquier otro cliente, y lo valida contra el `/.well-known/jwks.json` del hub (RS256) e hidrata la cuenta llamando a la query GraphQL `iamMeAccount` del hub con el token del usuario. Comprueba el `typ` de la cabecera, el emisor y que la audiencia sea igual a su propio `OAUTH_APPLICATION_CODE`, de modo que un token emitido para otra aplicación se rechaza. La autorización se resuelve entonces desde `dPermissions` — el `scope` de OAuth es un passthrough cosmético y no concede nada en este modelo de primera parte.

### Tokens, revocación y sesiones

El access token es un JWT con exactamente estos claims: `sub` (la cuenta), `jti` (el id de su fila `o_auth_access_token`), `client_id` y `aud` (el código de la aplicación), `iss`, `iat` y `exp`. Su cabecera es `typ: at+jwt` con un `kid` (RFC 9068). No lleva permisos, roles ni tenants: esos datos salen de la cuenta, no del token. Un token de suplantación añade un claim `act`. Un token pedido con `resource` igual a `MCP_RESOURCE_URL` lleva en cambio esa URL como `aud`, y solo lo acepta el [servidor MCP](../mcp-server/).

En un hub, el guard carga la fila del token en **cada** petición y lo rechaza si la fila falta, está revocada o ha expirado, o si la cuenta falta o está inactiva. Por eso un token se puede revocar al instante, y una cookie `hub_session`, que comparte la clave de firma pero tiene `typ: hub-session+jwt`, se rechaza como Bearer.

- **Los refresh tokens** son cadenas aleatorias y solo se guardan como hash SHA-256. Cada uso rota el token de forma atómica. Presentar un token que ya se rotó o se revocó se interpreta como una fuga: se revoca toda la familia de refresh tokens y los access tokens emparejados con ellos.
- **Desactivar una cuenta, cambiar su contraseña o borrar su usuario** revoca todos los access tokens, refresh tokens, sesiones del hub y sesiones de navegador de esa cuenta en la misma petición, e invalida sus códigos de autorización sin canjear.
- **Borrar una cuenta que tiene usuario requiere dos pasos**: primero el usuario (`iamDeleteUserById`, permiso `iam.user.delete`) y después la cuenta. Hasta entonces, borrar la cuenta responde `409`. Entre los dos pasos, la cuenta conserva su estado, sus roles y sus tenants.
- **La sesión del hub** es una fila en el servidor. Al revocar la fila termina la sesión, y el siguiente `/authorize` trata la cookie como no autenticada.
- **La sesión de navegador** es otra fila en el servidor, en el backend de cada aplicación web, y contiene los tokens de esa aplicación. Consulta [Sesión de navegador](../browser-session/).
- **El login se bloquea por usuario**: tras `OAUTH_LOGIN_MAX_ATTEMPTS` fallos, la cuenta queda bloqueada durante `OAUTH_LOGIN_LOCK_SECONDS`.

Un satélite no puede leer las filas del hub, así que guarda la cuenta en caché por `jti` durante cinco minutos. Esa caché es el retardo real de revocación, y solo existe en los satélites.

## Cuándo aplica

- Ves el aviso de arranque de que `OAUTH_STRATEGY=none` y necesitas elegir un proveedor real.
- Estás conectando una app nueva para que delegue el login en un hub existente — mira [Conectar un satélite a un Aurora Hub](/aurora-catalyst-docs/es/tutorials/getting-started/install-satellite/).
- Estás depurando un `401 invalid_client` o un `400 invalid_request` durante el ida y vuelta del Authorization Code.

## Concesiones y límites

- **`none` es solo para arranque.** Existe para que una instalación limpia arranque; si lo llevas a producción, todo endpoint sin permiso declarado queda abierto.
- **Solo `local-provider` firma con el par de claves.** Un hub no arranca sin su clave privada, consulta [`catalyst keys`](/aurora-catalyst-docs/es/reference/cli-commands/keys/). Un satélite no firma nada y valida con el JWKS del hub, pero también necesita su propio par: con él cifra los tokens de sus sesiones de navegador.
- **Un redirect URI por cliente.** `OAuthClient.redirect` es una sola cadena y se compara de forma exacta; un cliente sirve un único callback de satélite.
- **El almacén del verifier PKCE es en memoria.** Con varias instancias, un verifier guardado en una es invisible para otra, así que el comienzo y el callback de un mismo inicio de sesión deben llegar a la misma instancia.
- **La revocación se retrasa en los satélites, no en el hub.** El hub comprueba la fila del token en cada petición. Un satélite guarda en caché la cuenta validada por token durante cinco minutos, así que una revocación o un cambio de permisos le llega pasada esa ventana.

## Relacionado

- [Sesión de navegador](../browser-session/) — cómo funciona la aplicación web sin guardar ningún token.
- [Suplantación de cuentas](../account-impersonation/) — actuar como otra cuenta sin compartir contraseña.
- [Autoservicio de la cuenta](../account-self-service/) — restablecer y cambiar la contraseña, e inicio de sesión en dos pasos.
- [Servidor MCP](../mcp-server/) — un conector personalizado de Claude inicia sesión como cliente CIMD y recibe un token confinado a `/mcp`.
- [Conectar un satélite a un Aurora Hub](/aurora-catalyst-docs/es/tutorials/getting-started/install-satellite/) — la receta práctica.
- [`catalyst keys`](/aurora-catalyst-docs/es/reference/cli-commands/keys/) — genera el par de claves RSA.
