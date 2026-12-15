---
title: Exponer módulos a Claude mediante MCP
description: Activa el servidor MCP de solo lectura en un proyecto, desde instalar el paquete mcp hasta tener un conector personalizado funcionando en Claude — variables de entorno, el flag hasMcp, la aplicación OAuth de Claude, el permiso mcp.access y las comprobaciones que demuestran que funciona.
---

## Objetivo

Que un usuario añada tu despliegue como conector personalizado en Claude, inicie sesión con su propia cuenta de Aurora y haga preguntas que Claude responde leyendo los módulos que elegiste, con los permisos y los tenants de esa cuenta.

## Antes de empezar

- El backend emite sus propios tokens: `OAUTH_STRATEGY=local-provider`. El servidor MCP no existe con `aurora-hub` ni con `none`, y declararlo en esos modos hace fallar el arranque.
- El paquete `identity` está instalado (IAM y OAuth). `mcp` lo requiere, y `catalyst add mcp` lo añade si falta.
- Tu CLI incluye el paquete `mcp`. Comprueba que `mcp` aparece en la lista que ofrece `catalyst add` sin argumento.
- Puedes publicar el backend por HTTPS en una URL pública. Los servidores de Claude lo llaman, así que `localhost` no basta. Para una prueba local sirve un túnel hacia el puerto del backend.
- Conoces [cómo funciona el servidor MCP](../../../concepts/backend/mcp-server/): qué alcanza el token y por qué siempre se pide iniciar sesión de nuevo.

## Pasos

1. **Lleva el proyecto a la CLI que incluye `mcp`.** `catalyst add` se niega a ejecutarse mientras la versión de la CLI difiera de la de `aurora.lock.yaml`, así que actualiza primero:

   ```bash
   catalyst upgrade
   ```

   Ejecuta los pasos que imprime. Entre ellos está `pnpm db:generate --name identity`, porque esta versión cambia tres columnas de o-auth: `OAuthApplication.code` crece a 255 caracteres para que quepa una URL `https`, y el código de autorización y el access token ganan las columnas anulables `resource` y `audience`. Aplica esa migración como de costumbre: consulta [Gestionar migraciones de esquema con drizzle-kit](../manage-schema-migrations/).

2. **Instala el paquete.**

   ```bash
   catalyst add mcp
   ```

   Instala solo la mitad de backend (`src/@api/mcp`, `src/@app/mcp`, `src/@config/mcp`), la dependencia `@modelcontextprotocol/sdk` y el `McpModule` en el `AppModule` generado. El paquete no tiene tablas, así que no necesita migración propia. Al terminar avisa de que falta `MCP_RESOURCE_URL`, una clave obligatoria: la defines en el paso siguiente. El procedimiento general está en [Instalar y actualizar paquetes](../../workflow/install-and-upgrade-packages/).

   No editas `src/@config/mcp/`. Enlaza los dos registros generados que lee el servidor (los field schemas y las entradas de módulo MCP) y no cambia por módulo.

3. **Define las variables de entorno** en `backend/.env`:

   ```ini
   OAUTH_STRATEGY=local-provider
   MCP_RESOURCE_URL=https://erp.example.com/mcp
   OAUTH_CIMD_ALLOWED_HOSTS=claude.ai
   # OAUTH_CIMD_MAX_AUTH_AGE_SECONDS=60
   ```

   | Variable | Por defecto | Significado | Si falta o es errónea |
   | --- | --- | --- | --- |
   | `MCP_RESOURCE_URL` | ninguno | URL pública del endpoint MCP. Debe ser absoluta y tener ruta (`/mcp`). Su ruta es la del endpoint, y su origen es el emisor que anuncian los documentos de descubrimiento. La audiencia del access token se compara con ella carácter a carácter. | Sin declarar: `/mcp` y los dos documentos de descubrimiento responden `404`, y `/authorize` rechaza cualquier `resource`. Si no es una URL o no tiene ruta, el arranque falla nombrando el valor. |
   | `OAUTH_STRATEGY` | `none` | Debe ser `local-provider`. | Con cualquier otro valor y `MCP_RESOURCE_URL` declarada, el arranque falla nombrando ambas variables. |
   | `OAUTH_CIMD_ALLOWED_HOSTS` | vacío | Nombres de host separados por comas, sin distinguir mayúsculas, cuyo documento de metadatos de cliente puede descargar el backend. Para Claude: `claude.ai`. | Vacía o sin definir: ningún cliente CIMD puede autorizarse (`400`). |
   | `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` | `60` | Antigüedad máxima del inicio de sesión para que un cliente CIMD reciba un código. | Un valor no numérico vuelve a `60`. |
   | `OAUTH_SIGN_IN_FRONTEND_URL` | `http://localhost:4200` | Frontend al que `/authorize` envía al usuario para iniciar sesión, junto con `OAUTH_SIGN_IN_PATH` (por defecto `/auth/sign-in`). | El navegador del usuario tiene que abrirlo: con un valor erróneo, la página de inicio de sesión nunca aparece. |
   | `APP_PORT` | `3000` | Puerto en el que escucha el backend. `query_resource` llama a `http://127.0.0.1:<APP_PORT>/graphql`. | Si no es el puerto en el que escucha, toda consulta responde `The query could not be executed.` |

   Las variables se leen una vez al arrancar. Reinicia el backend tras cualquier cambio.

4. **Publica el backend en el origen de `MCP_RESOURCE_URL`.** Ese origen tiene que llegar al backend, en su raíz, porque los metadatos del servidor de autorización derivan de él todos los endpoints:

   - `<origen>/mcp` (la ruta que declaraste): el endpoint MCP, al que llama Claude;
   - `<origen>/.well-known/oauth-protected-resource/mcp` y `<origen>/.well-known/oauth-authorization-server`: los documentos de descubrimiento, a los que llama Claude;
   - `<origen>/api/o-auth/authorize`: se abre en el navegador del usuario;
   - `<origen>/api/o-auth/token`: al que llama Claude.

   El backend necesita además salida HTTPS hacia `claude.ai`: descarga el documento de metadatos de cliente de Claude durante la autorización, con un límite de 5 segundos.

   Para una prueba local, apunta un túnel al puerto del backend y usa la dirección HTTPS del túnel como origen de `MCP_RESOURCE_URL`. Si cambia, reinicia el backend.

5. **Elige los módulos que Claude puede leer.** Añade `hasMcp: true` a nivel de módulo en cada `blueprint/<bc>/<module>.module.yaml`:

   ```yaml
   boundedContextName: library
   moduleName: book
   hasOAuth: true
   hasMcp: true
   description: |
     Books of the catalog, with their author and publication date.
   ```

   Claude ve la descripción del módulo y la de cada propiedad, así que escríbelas para alguien que no conoce el dominio. El flag tiene que ser un booleano literal y solo afecta al módulo que lo declara, nunca a sus hijos. Un módulo que incluye `paginate` en `excludedOperations` no puede declararlo: el servidor lee a través de esa query. Consulta [Claves del YAML de módulo](../../../reference/module-yaml/#claves-de-módulo).

6. **Regenera cada módulo marcado.**

   ```bash
   catalyst generate back module --name=library/book --force
   ```

   El `*.field-schema.ts` generado lleva ahora las descripciones de las propiedades y exporta la entrada MCP del módulo: identificador `library/book`, descripción, permiso de lectura `library.book.get` y operación de paginación. El generador registra la entrada en `project.composition.ts`. No cambia nada en la base de datos ni en el frontend. Si quitas el flag y regeneras, la entrada desaparece.

7. **Reinicia el backend y revisa el arranque.** Tiene que arrancar sin errores. Al arrancar, IAM recoge también el permiso `mcp.access` que declara el paquete.

8. **Registra Claude como aplicación OAuth.** Claude se identifica con un Client ID Metadata Document (CIMD): una URL `https` que es su `client_id` y que publica sus direcciones de retorno. El backend nunca registra un cliente por su cuenta, así que un administrador crea dos registros en el panel.

   En la pantalla **Aplicaciones** de OAuth, crea la aplicación:

   | Campo | Valor |
   | --- | --- |
   | **Código** | `https://claude.ai/oauth/mcp-oauth-client-metadata` |
   | **Nombre** | `Claude` |
   | **Método de autenticación del endpoint de token** | **Ninguno (cliente público)** |

   En la pantalla **Clientes**, crea el cliente:

   | Campo | Valor |
   | --- | --- |
   | **Tipo de concesión** | **Código de autorización** |
   | **Aplicaciones** | la aplicación anterior |
   | **Nombre** | `Claude` |
   | **Redirigir** | `https://claude.ai/api/mcp/auth_callback` |
   | **Activo** | activado |

   El código debe ser exactamente la URL que envía Claude, y el redirect, exactamente una de las `redirect_uris` que lista su documento. Ambos valores se midieron contra claude.ai el 2026-12-13. Si Claude los cambia, el log del backend nombra el nuevo `client_id` en el primer intento rechazado (consulta [Resolución de problemas](#resolución-de-problemas)). La aplicación solo necesita este cliente: el refresco queda ligado al cliente que emitió el token.

9. **Da acceso a quienes vayan a usar el conector.** Dos permisos deciden qué alcanza un usuario:

   - `mcp.access`, para usar el conector. Sin él, el endpoint responde `403`. El paquete no lo asigna a ningún rol. El rol Administrator del arranque inicial lo recibe como todos los permisos cuando se ejecuta el seeder de arranque (fuera de producción, o con `BOOTSTRAP_SEED=true`). En un primer arranque en frío el permiso puede llegar después del seeder: reinicia una vez. Cualquier otro rol lo recibe por asignación manual en IAM.
   - `<bc>.<module>.get` de cada módulo marcado que el usuario pueda leer, que probablemente ya tiene para el panel.

   Los permisos de la cuenta se cachean hasta cinco minutos, así que una asignación nueva puede tardar eso en notarse.

10. **Añade el conector en Claude.** Crea un conector personalizado y dale solo la URL, exactamente como la declaraste en `MCP_RESOURCE_URL` (`https://erp.example.com/mcp`). Claude descubre todo lo demás. Al conectarlo, Claude abre en el navegador tu página de inicio de sesión con el aviso **Acceso solicitado por claude.ai**. Inicia sesión con la cuenta de Aurora, con el segundo factor si lo tiene. El navegador vuelve a Claude y el conector muestra tres herramientas: **List readable resources**, **Describe a resource** y **Query a resource**.

    Se pide iniciar sesión aunque ya la tengas abierta en el panel. Es a propósito: solo una sesión creada en los últimos `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` autoriza a Claude.

## Comprueba que funciona

Sustituye el origen por el tuyo.

1. **Sin token, `/mcp` remite a los metadatos.**

   ```bash
   curl -si -X POST https://erp.example.com/mcp \
     -H 'content-type: application/json' \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}' | head -5
   ```

   Espera un `401` y `WWW-Authenticate: Bearer resource_metadata="https://erp.example.com/.well-known/oauth-protected-resource/mcp"`. Un `404` significa que `MCP_RESOURCE_URL` no está declarada o que el paquete no está instalado.

2. **Los metadatos del recurso protegido lo nombran.**

   ```bash
   curl -s https://erp.example.com/.well-known/oauth-protected-resource/mcp
   ```

   Espera `"resource": "https://erp.example.com/mcp"`, `"authorization_servers": ["https://erp.example.com"]` y `"bearer_methods_supported": ["header"]`.

3. **Los metadatos del servidor de autorización anuncian CIMD.**

   ```bash
   curl -s https://erp.example.com/.well-known/oauth-authorization-server
   ```

   Espera `"issuer": "https://erp.example.com"`, `"authorization_endpoint": "https://erp.example.com/api/o-auth/authorize"`, `"client_id_metadata_document_supported": true` y `"code_challenge_methods_supported": ["S256"]`.

4. **Claude lee datos.** En una conversación con el conector activo, pregunta qué recursos puede leer. La respuesta lista los módulos marcados que la cuenta puede leer, por `<bc>/<module>` y descripción. Después pide unas filas de uno: Claude llama a `query_resource` y recibe como mucho 25 filas salvo que pida más, nunca más de 100.

## Resolución de problemas

**`/mcp` responde `404`.** `MCP_RESOURCE_URL` no está declarada, o el paquete `mcp` no está instalado. Con la variable declarada, comprueba que su ruta coincide con la URL a la que llamas.

**El arranque falla con `MCP_RESOURCE_URL is declared but OAUTH_STRATEGY is "…"`.** El servidor MCP solo funciona con `local-provider`. Define `OAUTH_STRATEGY=local-provider` o quita `MCP_RESOURCE_URL`.

**El arranque falla con `MCP_RESOURCE_URL="…" is not an absolute URL` o `has no path`.** Usa la URL completa con su ruta, por ejemplo `https://erp.example.com/mcp`.

**El arranque falla con `MCP module entry "<bc>/<module>" names the aggregate …, which has no field schema in the registry`.** La composición no está al día con los ficheros generados. Regenera ese módulo.

**Al conectar aparece un `400` en lugar del inicio de sesión, y el log dice `Rejected unregistered CIMD client_id "https://…"`.** Ninguna aplicación tiene esa URL como código. Créala con el código exactamente como aparece en el log (paso 8).

**`400`, y el log dice `CIMD document of "https://…" refused: <motivo>`.** El backend no pudo usar el documento de Claude:

- `host not allowed`: añade el host a `OAUTH_CIMD_ALLOWED_HOSTS` y reinicia.
- `HTTP <estado>`, `body over 5 KB`, `body is not JSON` o un mensaje de red: el backend no puede descargar el documento. Revisa su salida HTTPS hacia ese host.

**`400` sin ninguna de esas líneas en el log.** La aplicación no está declarada como **Ninguno (cliente público)**, no tiene un cliente **Código de autorización** activo, el campo **Redirigir** del cliente difiere del que presenta Claude, o el documento no lista ese redirect. Revisa carácter a carácter los dos registros del paso 8. Un error `invalid_target` significa que Claude no envió `resource`, o que envió uno que no es exactamente `MCP_RESOURCE_URL`.

**Aparece el inicio de sesión aunque ya tenías la sesión abierta.** Es lo esperado: un cliente CIMD siempre necesita un inicio de sesión reciente. Si vuelve a aparecer después de iniciar sesión, la vuelta a `/authorize` llegó más de `OAUTH_CIMD_MAX_AUTH_AGE_SECONDS` después del inicio de sesión.

**El conector deja de funcionar con `401` y `error="invalid_token"`.** El token no se emitió para este recurso. Ocurre cuando `MCP_RESOURCE_URL` cambió después de que el conector iniciara sesión, porque la audiencia se compara exactamente. Desconéctalo y vuelve a conectarlo. Un token revocado o caducado da la misma respuesta, y Claude vuelve a iniciar el inicio de sesión.

**`403` con `error: "forbidden"` y `The account lacks the mcp.access permission.`** Asigna `mcp.access` a uno de los roles de la cuenta (paso 9) y deja hasta cinco minutos por la caché.

**Falta un módulo en `list_resources`, o una herramienta responde `Unknown module "<bc>/<module>"`.** El módulo no declara `hasMcp: true` (o no se regeneró), o la cuenta no tiene `<bc>.<module>.get`. Los dos casos dan la misma respuesta a propósito.

**`query_resource` responde `The query could not be executed.`** Falló la llamada interna a `/graphql`. Comprueba que `APP_PORT` es el puerto en el que escucha el backend.

## Relacionado

- [Servidor MCP](../../../concepts/backend/mcp-server/): cómo funcionan el flujo, el confinamiento del token y el permiso, y qué queda fuera.
- [Claves del YAML de módulo](../../../reference/module-yaml/): `hasMcp` y sus errores de generación.
- [Estrategias de autenticación](../../../concepts/backend/authentication-strategies/): `local-provider`, aplicaciones, clientes y tokens.
- [Instalar y actualizar paquetes](../../workflow/install-and-upgrade-packages/): `catalyst add` y `catalyst upgrade`.
