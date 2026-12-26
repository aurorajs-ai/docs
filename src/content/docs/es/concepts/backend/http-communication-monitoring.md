---
title: Monitorización de comunicaciones HTTP
description: Cómo una integración que llama a un sistema externo se declara para dejar registro de lo que envió y recibió, qué guarda cada nivel de captura, qué se enmascara, cómo la escritura nunca frena la llamada y cuánto tiempo se conserva el registro.
---

## Por qué existe

Un cliente que integra Aurora Catalyst con SAP, un buzón de correo o un proveedor de IA tiene que poder responder «¿qué enviamos a ese sistema y qué contestó?» desde la aplicación, no desde el log de un servidor. Una llamada saliente que no deja rastro no se puede diagnosticar después.

Catalyst registra las llamadas HTTP salientes de las integraciones que **se declaran**. Una llamada hecha con cualquier otro cliente no deja nada: no hay un interceptor global ni una tabla de URL que decida qué se monitoriza. Quien sabe con qué sistema habla un cliente lo declara, en el sitio donde ese cliente se crea.

## Cómo funciona

### La declaración y el monitor

El contrato es el token `AUDITING_HTTP_MONITOR`, declarado en el scaffold (`@aurora/modules/http-monitor/`) para que el código del scaffold, como los adaptadores de buzón, lo use sin tener ningún paquete instalado. La implementación pertenece al bounded context `auditing` y viaja dentro del paquete `tools`; un provider de bridges enlaza una con otro. Es el mismo patrón que `ACCOUNT_LOADER` en [Ports entre bounded contexts](../cross-bounded-context-ports/).

Un consumidor inyecta el monitor y le pide un cliente pasando una declaración:

| Campo de la declaración | Significado |
| --- | --- |
| `system` | Nombre del sistema externo, en kebab-case, hasta 63 caracteres. Es el filtro de la pantalla. |
| `level` | `METADATA` o `PAYLOAD`. |
| `maskedBodyFields` | Lista opcional de claves del cuerpo cuyo valor se sustituye por `"[masked]"`. |

El monitor ofrece tres operaciones:

- `createHttpService(declaration)` devuelve una instancia de axios envuelta como `HttpService` de Nest.
- `createFetch(declaration)` devuelve una función con la firma de `fetch`, para el código que llama al `fetch` global y para los SDK que aceptan uno propio (los clientes de Anthropic y OpenAI lo aceptan).
- `withBusinessKey(key, fn)` ejecuta `fn` dentro de un ámbito: toda llamada monitorizada hecha en su interior lleva esa clave.

Una declaración inválida (un `system` vacío o que no es kebab-case, un nivel desconocido) lanza un error al crear el cliente, es decir, al arrancar, donde nace el fallo. El cliente se crea una vez por consumidor, nunca en cada llamada. Las declaraciones que existen hoy son `sap`, `google`, `microsoft-graph`, `anthropic` y `openai-compatible`.

### Qué guarda cada nivel

| Nivel | Se guarda |
| --- | --- |
| `METADATA` | Sistema, método, URL, estado, duración, error, identidad (actor, suplantador, tenants y id de correlación) y clave de negocio. Ni cabeceras ni cuerpos. |
| `PAYLOAD` | Todo lo anterior, más las cabeceras y los cuerpos de la petición y de la respuesta. |

Las integraciones de IA usan `METADATA` a propósito: sus preguntas y respuestas ya las guarda, con su propio permiso y su propia retención, el módulo al que pertenecen. Microsoft Graph usa `PAYLOAD` y enmascara `client_secret`, `access_token` y `refresh_token`; Google usa `METADATA`.

### Enmascarado, truncado y la regla de cierre seguro

En el nivel `PAYLOAD` el cuerpo pasa por tres pasos, en este orden:

1. **Clasificar** por tipo de contenido: JSON, formulario, otro texto o binario. Un cuerpo binario guarda solo su tamaño.
2. **Enmascarar.** En JSON (a cualquier profundidad) y en cuerpos de formulario, el valor de cada clave declarada se sustituye por `"[masked]"`. La coincidencia es por nombre de clave exacto, sensible a mayúsculas. Las cabeceras `authorization`, `proxy-authorization`, `cookie`, `set-cookie` y `x-api-key` se guardan siempre como `[masked]`, sin necesidad de declararlas.
3. **Truncar** a 64 KiB, en un límite de carácter. Se conservan el tamaño original y una marca `truncated`.

Un cuerpo de texto de más de 8 MiB no se guarda: el cuerpo es nulo, se registra el tamaño y la marca es true.

La regla es de **cierre seguro** (*fail closed*: ante la duda, no se guarda): cuando la declaración lista campos y un cuerpo no se puede enmascarar por clave (texto libre, JSON que no se interpreta o está demasiado anidado, texto que no se puede decodificar) y su texto contiene el nombre de un campo declarado, el cuerpo no se guarda. Queda como nulo, con su tamaño y la marca en true. Un cuerpo que no nombra ningún campo declarado se guarda tal como llegó. La pantalla de detalle distingue «no guardado», «no capturado» (una llamada `METADATA`) y «sin cuerpo».

### Quién hizo la llamada y la clave de negocio

La identidad sale del [contexto de petición](../request-context/) al empezar la llamada. Una llamada hecha **sin contexto abierto no se registra** y deja un aviso en el log con el nombre del sistema; se corrige en quien llama, que abre un contexto (`@WithSystemContext` en un cron, `RequestContext.runFromJob` en un worker).

La clave de negocio (hasta 255 caracteres) es un ámbito ambiental que posee el monitor. Llega a toda llamada hecha dentro de `withBusinessKey`, incluidas las de las entrañas de un SDK, y por eso no es un parámetro de cada llamada. El coste es que es implícita: un callback que sobrevive al ámbito, como un temporizador programado antes, conserva la clave con la que nació o la pierde.

### La escritura nunca frena la llamada

La captura va separada de la llamada real. El interceptor toma lo que necesita y difiere la serialización, el enmascarado y el truncado. Los registros van a un búfer acotado en memoria (5000 registros o 32 MiB de cuerpos) que un recorder vuelca cada 2 segundos, o en cuanto hay 100 esperando, en inserciones de 100 filas sobre una sola conexión. Un fallo al capturar o escribir se registra en el log y nunca llega a quien llama. Un búfer lleno descarta registros y deja un aviso por intervalo. Una inserción fallida no se reintenta.

### Lectura, retención e interruptor

El registro vive en el agregado de solo lectura `auditing/http-communication`: ninguna API lo crea, lo actualiza ni lo borra. Leer exige el permiso `auditing.httpCommunication.get`, concedido solo a los administradores y sin acotar por tenant. El listado se ordena por orden de escritura, del más reciente al más antiguo, se puede filtrar por sistema y su búsqueda coincide **solo con la clave de negocio**: cualquier otra columna devolvería registros que solo mencionan el término en una URL o en un error.

La clave de key-value `auditing.httpCommunication.retentionDays` (`NUMBER`, sembrada con `30`) fija cuánto se conserva un registro. Un servicio programado diario borra los registros caducados por lotes, bajo un advisory lock. Un valor ausente o inválido no borra nada y deja un aviso con el nombre de la clave. Es independiente de `auditing.retentionDays`, que gobierna la [auditoría de cambios de datos](../data-change-auditing/).

`AUDITING_HTTP_COMMUNICATION_ENABLED` se lee una sola vez al arrancar, y la purga de retención sigue ejecutándose sea cual sea su valor. Se describe en el [Manifiesto de paquete](../../../reference/package-manifest/#variables-de-entorno-que-escribe-un-paquete). Es distinta de `AUDITING_DATA_CHANGE_ENABLED` a propósito: apagar un log de diagnóstico no debe apagar el log de quién cambió qué, ni al revés.

## Cuándo aplica

- Un cliente necesita ver, desde la aplicación de administración, qué se intercambió con SAP, un proveedor de buzones o un servicio de IA.
- Añades una integración que llama a un sistema externo y quieres que deje registro.
- Ves el aviso `HTTP call of system '<system>' not recorded: no request context open`.

## Compromisos y límites

- **Solo se registran los clientes declarados.** Axios sin envolver, un `fetch` que no crea el monitor, las peticiones entrantes y las llamadas internas de bucle local no dejan nada. Declararlos es responsabilidad del desarrollador.
- **Nunca mutes `response.data` de un `HttpService` monitorizado.** La captura de axios corre en `setImmediate`, después de la continuación de quien llama, así que el registro mostraría el valor mutado y no lo que viajó por la red. Por la misma razón, el tamaño registrado es el del texto capturado, no el de los bytes en la red.
- **Un SIGTERM antes del volcado pierde el búfer**, como máximo un intervalo de registros. La aplicación no activa los shutdown hooks, así que el volcado final solo se ejecuta en `app.close()` (tests y REPL).
- **Los nombres de campo ofuscados son un riesgo residual de enmascarado.** La comprobación de nombres es literal sobre el texto decodificado: un nombre disfrazado a propósito dentro de un cuerpo sin estructura, o un nombre incrustado en otras claves, no se detecta. Una integración nueva que declare `PAYLOAD` debe comprobar que ninguno de sus cuerpos ni de sus query strings lleva un secreto en una forma que las reglas no cubren.
- **`PAYLOAD` guarda datos personales**, como el contenido de un correo. La lectura se limita a administradores y el registro se purga a los 30 días por defecto.
- **Sin reprocesado ni reintento.** El registro es un log de diagnóstico, no una cola.

## Relacionado

- [Guía: Monitoriza una integración HTTP](../../../guides/backend/monitor-an-http-integration/)
- [Concepto: Auditoría de cambios de datos](../data-change-auditing/)
- [Concepto: Ports entre bounded contexts](../cross-bounded-context-ports/)
- [Concepto: Catálogo de buzones y puerto de lectura](../mailbox/)
- [Concepto: Contexto de petición](../request-context/)
- [Referencia: Manifiesto de paquete, `AUDITING_HTTP_COMMUNICATION_ENABLED`](../../../reference/package-manifest/#variables-de-entorno-que-escribe-un-paquete)
