---
title: Servidor MCP
description: Cómo el servidor MCP de solo lectura permite que un conector personalizado de Claude consulte los datos de un despliegue — descubrimiento, OAuth con Client ID Metadata Documents, un token confinado a un recurso, consultas que se ejecutan como quien llama y el permiso mcp.access.
---

## Por qué existe

Un usuario de negocio quiere preguntar a Claude por sus propios datos de Aurora: «¿qué pedidos siguen abiertos para este cliente?». Claude se conecta a sistemas externos mediante el Model Context Protocol (MCP), y un conector personalizado necesita cuatro cosas del otro lado: un endpoint MCP, documentos de descubrimiento que digan dónde iniciar sesión, una forma de identificar a Claude como cliente OAuth y tokens emitidos para ese endpoint. Aurora no tenía ninguna.

El paquete `mcp` las añade, en modo solo lectura. La regla que da forma a todo lo demás: lo que un usuario lee a través del conector ya podía leerlo por GraphQL con la misma cuenta. El conector añade un canal, nunca autoridad.

## Cómo funciona

### Descubrimiento

El despliegue declara una URL, `MCP_RESOURCE_URL`, por ejemplo `https://erp.example.com/mcp`. A partir de ella el backend sirve tres rutas públicas fuera del prefijo `/api`:

- el endpoint MCP en la ruta de la URL (`/mcp`);
- los metadatos del recurso protegido (RFC 9728) en `/.well-known/oauth-protected-resource/mcp`, que nombran el recurso y su servidor de autorización;
- los metadatos del servidor de autorización (RFC 8414) en `/.well-known/oauth-authorization-server`, cuyo emisor es el origen de la URL y cuyos endpoints son los ya existentes `/api/o-auth/authorize`, `/token` y `/revoke`.

Una petición a `/mcp` sin token recibe `401` con `WWW-Authenticate: Bearer resource_metadata="…"`. Claude sigue esa cabecera hasta los metadatos y de ahí al inicio de sesión. Si la URL no está declarada, las tres rutas responden `404`: la funcionalidad no existe.

### Claude como cliente OAuth: CIMD

Claude no se registra de forma dinámica. Se identifica con un Client ID Metadata Document (CIMD): su `client_id` es una URL `https`, y esa URL sirve un documento JSON que lista, entre otras cosas, sus direcciones de retorno.

Aurora acepta ese `client_id` solo si un administrador lo registró antes, como una aplicación pública normal (método `NONE`) cuyo código es la URL, con un cliente Authorization Code activo. En `/authorize`, el backend:

1. busca la aplicación registrada, o responde `400` y deja en el log el `client_id` rechazado;
2. comprueba el host de la URL contra `OAUTH_CIMD_ALLOWED_HOSTS` antes de descargar nada;
3. descarga el documento por `https`, sin seguir redirecciones, en un máximo de 5 segundos y 5 KB;
4. exige que el `client_id` del documento sea igual a la URL, y que sus `redirect_uris` contengan el `redirect_uri` presentado;
5. exige que ese `redirect_uri` coincida también con el del cliente registrado.

Todo ello ocurre antes de mirar la sesión, así que una petición incorrecta nunca llega a la página de inicio de sesión. Como la fila del cliente existe, los flujos de token, refresco y revocación son los mismos que usa cualquier otro cliente.

### Un inicio de sesión reciente, siempre

Para un cliente CIMD no basta con una sesión ya abierta: solo una sesión creada en los últimos `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` (60 por defecto) autoriza el código. Así se cierra el *consent phishing*, el robo de una autorización mediante un enlace trampa. Un atacante crea en su propio Claude un conector que apunta a tu despliegue y te envía el enlace de autorización. Si tu sesión abierta en el panel emitiera el código sin preguntar, acabaría en el conector del atacante. Con la regla, lo que ves es un inicio de sesión inesperado.

Esa página de inicio de sesión muestra «Acceso solicitado por» y el host leído del `client_id` (`claude.ai`), nunca el `client_name` que el documento afirma sobre sí mismo.

### Un token confinado a un recurso

Claude pide el token con `resource` igual a `MCP_RESOURCE_URL` (el *resource indicator* de RFC 8707), y un cliente CIMD está obligado a pedirlo. La audiencia del token (`aud`) pasa a ser esa URL en lugar del código de la aplicación, y el refresco la conserva.

La audiencia funciona en las dos direcciones:

- `/mcp` solo acepta un token cuya audiencia sea exactamente `MCP_RESOURCE_URL`. Un token del panel se rechaza.
- Un token con esa audiencia se rechaza con `401` en cualquier otro sitio: GraphQL, REST, el handshake de WebSocket y la suplantación. Es una credencial que guarda un tercero, así que recibe el mínimo privilegio que le sirve.

La única excepción es la llamada interna que hace `query_resource`, descrita a continuación.

### Las consultas se ejecutan como quien llama

El servidor expone exactamente tres herramientas, todas marcadas con `readOnlyHint: true`:

| Herramienta | Qué devuelve |
| --- | --- |
| `list_resources` | Los módulos marcados con `hasMcp: true` que la cuenta puede leer (`<bc>.<module>.get`), con su identificador `<bc>/<module>` y su descripción. |
| `describe_resource` | Nombre, tipo, descripción, nulabilidad y opciones de enum de cada propiedad, y nombre, destino y cardinalidad de cada relación. Omite las propiedades `password` y `encrypted`. |
| `query_resource` | `total`, `count` y `rows` de la query de paginación del módulo, con un `where` y un `order` en el Query DSL de Aurora. `limit` vale 25 por defecto y como mucho 100, un presupuesto para el contexto del modelo. |

`query_resource` no llama directamente al handler. Envía la query de paginación generada del módulo a `http://127.0.0.1:<APP_PORT>/graphql`, en el mismo proceso, con la cabecera `Authorization` de quien llama. Así, el guard de permisos, la restricción de tenant, la validación del DSL y el enmascarado de `@Format` actúan exactamente igual que con cualquier cliente GraphQL. Esa llamada interna lleva un secreto aleatorio que se genera en cada arranque, y es lo único que deja pasar el token confinado por `/graphql`. El token nunca sale del host, y por eso no es el *token passthrough* (reenviar el token a otro servidor) que prohíbe la especificación de MCP.

Un módulo que la cuenta no puede leer y uno que no existe reciben la misma respuesta, así que el conector no revela nada de los módulos que la cuenta no ve.

Las descripciones salen del YAML. La generación las copia en el field schema solo de los módulos marcados, junto con una entrada que nombra el módulo, su permiso de lectura y su operación de paginación. El servidor lee ambos registros en tiempo de ejecución y nunca lee `blueprint/`.

### Quién puede usarlo: `mcp.access`

La audiencia decide qué token llega a `/mcp`. El permiso `mcp.access` decide qué cuenta puede usarlo. Una organización puede dejar que alguien lea datos en pantalla y aun así prohibirle exportarlos a un cliente de IA. Sin el permiso la respuesta es `403`, nunca `401`: el token es válido, y un `401` haría que Claude reiniciara el inicio de sesión en bucle. El paquete declara el permiso y no lo asigna a ningún rol. Solo el Administrator del arranque inicial lo recibe, como recibe todos los permisos.

## Cuándo aplica

- Un usuario quiere consultar los datos del despliegue desde Claude, en claude.ai o en Claude Desktop.
- Ves `hasMcp: true` en un `*.module.yaml`, o claves `description` en un `*.field-schema.ts` generado.
- `/mcp` responde `401` con `resource_metadata`, `403` con `forbidden`, o `404`.
- El log del backend muestra `Rejected unregistered CIMD client_id`.
- Un token tiene un `aud` que es una URL en lugar de un código de aplicación.

## Compromisos y límites

- **Solo lectura.** Ninguna herramienta crea, actualiza ni borra. Una futura herramienta de escritura tendrá que reutilizar el mismo guard y el mismo modelo de audiencia.
- **Solo `local-provider`.** El backend tiene que emitir sus propios tokens. Declarar la URL con `aurora-hub` o `none` hace fallar el arranque.
- **Sin registro dinámico de clientes ni clientes automáticos.** Un administrador registra a mano cada cliente CIMD. Confiar en un cliente solo porque apareció en `/authorize` sería el framework adivinando.
- **Una lista de hosts permitidos antes de cada descarga.** Solo se descargan documentos de los hosts de `OAUTH_CIMD_ALLOWED_HOSTS`, lo que limita qué puede hacer pedir un atacante al backend.
- **Una ventana de 60 segundos.** A quien inició sesión hace menos de `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` no se le vuelve a pedir. Es el compromiso habitual de `max_age`.
- **Un salto HTTP por consulta.** Pasar cada consulta por el pipeline completo de GraphQL cuesta una petición interna. Ejecutarla dentro del proceso sería una optimización posterior.
- **Sin `offset`, relaciones ni agregaciones en `query_resource`.** Solo `where`, `order` y `limit`.
- **Dos emisores.** El `issuer` de los metadatos es el origen de la URL, mientras que el `iss` del JWT sigue siendo `Aurora Catalyst`. RFC 9068 espera que coincidan, pero este backend es el único que verifica sus tokens, y cambiar `iss` rompería todos los satélites.
- **La exposición es por módulo y explícita.** Un flag en un módulo padre no llega a sus hijos.

## Relacionado

- [Exponer módulos a Claude mediante MCP](../../../guides/backend/expose-modules-through-mcp/): los pasos de activación, la comprobación y la resolución de problemas.
- [Estrategias de autenticación](../authentication-strategies/): `local-provider`, aplicaciones, clientes y tokens.
- [Alcance por tenant](../tenant-scope/): la restricción que hereda cada consulta.
- [Claves del YAML de módulo](../../../reference/module-yaml/#claves-de-módulo): el flag `hasMcp`.
