---
title: Contexto de petición
description: El contexto asíncrono que dice a cualquier capa quién actúa, en nombre de quién, sobre qué tenants y con qué id de correlación, y cómo lo abre o hereda cada punto de entrada.
---

## Por qué existe

El código de las capas profundas necesita a menudo saber quién actúa: un escritor de auditoría, un monitor de llamadas salientes, una línea de log. Pasar la cuenta, el suplantador y los tenants por cada firma es ruidoso, y falla en silencio en cuanto una capa olvida un parámetro. El trabajo en segundo plano es peor: un worker de cola, un cron o un listener arrancan sin ningún llamante.

El contexto de petición lo resuelve una sola vez. Cada unidad de trabajo (una petición HTTP, un job encolado, una ejecución programada, un turno de WebSocket) se ejecuta dentro de un contexto asíncrono, y cualquier capa lo lee sin recibirlo por parámetro.

## Cómo funciona

`RequestContext` es una fachada estática, exportada por `@aurorajs.dev/core-back`, sobre un único `AsyncLocalStorage`. Quien la usa trabaja con la fachada y nunca toca el almacenamiento. Un contexto abierto contiene exactamente cuatro valores:

| Lectura | Tipo | Significado |
| --- | --- | --- |
| `RequestContext.actor` | `{ kind, id } \| null` | Quién actúa. `kind` es `account`, `system` o `anonymous` (`REQUEST_CONTEXT_ACTOR_KIND`). |
| `RequestContext.impersonatedBy` | `string \| null` | Id de la cuenta real detrás de una [suplantación](../account-impersonation/). |
| `RequestContext.tenants` | `readonly string[]` | Ids de tenant del actor; siempre una lista, `[]` si no hay ninguno. |
| `RequestContext.correlationId` | `string` | Clave de trazado de la unidad de trabajo. Nunca es una entrada de autorización. |

No contiene ninguna transacción de base de datos ni datos de negocio. Las transacciones siguen viajando por parámetro.

### Leer fuera de un contexto lanza un error

Cualquier lectura fuera de un contexto abierto lanza `RequestContextNotOpenError`. No hay actor por defecto, ni id de correlación inventado, ni `isOpen()`: una unidad de trabajo que nunca abrió contexto es un fallo de cableado, y el error lo hace visible. El código que nunca lee el contexto se ejecuta sin él.

### Peticiones HTTP

Cada petición REST y GraphQL se ejecuta en su propio contexto, que abre un middleware registrado por `CoreModule.forRoot`. El contexto empieza con `actor: null`, `impersonatedBy: null` y `tenants: []`. Después el guard de autenticación copia en él la cuenta autenticada:

- Token normal: actor `{ kind: account, id }`, los tenants de la cuenta y `impersonatedBy: null`.
- Token de suplantación: el actor es la cuenta objetivo e `impersonatedBy` es el operador.
- `OAUTH_STRATEGY=none`: actor `{ kind: anonymous, id: 'anonymous' }` y sin tenants.
- Un endpoint sin `@Auth`, o un token rechazado: el actor sigue siendo `null`. Un contexto abierto sin actor es válido.

La cuenta sigue siendo la fuente de verdad; el contexto es una copia tomada cuando se ejecuta el guard.

### La cabecera `x-correlation-id`

La petición adopta la cabecera `x-correlation-id` entrante cuando es un único valor de 1 a 128 caracteres de `A-Z a-z 0-9 . _ : -`. En cualquier otro caso (ausente, repetida, demasiado larga, con otro carácter) genera un UUID. La respuesta siempre lleva el valor en uso en su propia cabecera `x-correlation-id`. Un valor inválido se sustituye, no se rechaza, así que un cliente nunca recibe un error por una cabecera de trazado. El alfabeto restringido garantiza además que el valor devuelto no puede partir una cabecera ni inyectar líneas en un log.

### Jobs encolados

Un job cruza una frontera de proceso, así que el contexto viaja dentro de los datos del job, bajo la clave reservada `__requestContext`: el id de correlación, el actor, el suplantador y los tenants del productor.

- El productor envuelve sus datos con `RequestContext.toJobData(data)`. Toma una instantánea del contexto en el momento de encolar y lanza un error fuera de un contexto.
- El worker ejecuta el job dentro de `RequestContext.runFromJob(job.data, fn)`. Un job sin sobre válido falla con `RequestContextEnvelopeMissingError` antes de ejecutar `fn`. El worker nunca sustituye el actor por uno de sistema.
- Un scheduler de jobs repetibles guarda una única plantilla que copia cada ejecución, así que no debe capturar el contexto actual. `RequestContext.toScheduledJobData(data, systemActorId)` escribe un actor de sistema, `tenants: []` y un id de correlación `null`, y cada ejecución genera el suyo.

La instantánea es el contexto del productor en ese momento: un cambio de roles entre encolar y ejecutar no se refleja.

### Métodos programados

Un método con `@Cron` o `@Interval` no tiene llamante. `@WithSystemContext('<bounded-context>.<job>')` lo ejecuta en un contexto nuevo cuyo actor es `{ kind: system, id }`, con `tenants: []` y un id de correlación nuevo en cada ejecución. El framework nunca envuelve un método programado que no lo declare. Los jobs que encola un cron llevan el contexto del cron.

### Listeners de eventos

Un listener de `@OnEvent` hereda el contexto del emisor, porque se ejecuta dentro de la llamada asíncrona del emisor, también con la opción `async` de EventEmitter2. La herencia solo se rompe cuando el trabajo sale del proceso a través de una cola, y ese camino lo cubre el sobre.

### El WebSocket de voz

Cada turno `voice:phrase` se ejecuta en un contexto nuevo cuyo actor es la cuenta reafirmada para ese mensaje, con un id de correlación nuevo por turno. Un mensaje que no escribe nada, como `voice:cancel-speech`, no recibe contexto.

## Cuándo aplica

- Escribes código que debe saber quién actúa (un escritor de auditoría, un monitor) y quieres leerlo desde cualquier capa.
- Añades un productor o un worker de BullMQ, un método con `@Cron` o `@Interval`, o un gateway de WebSocket.
- Un worker falla con `RequestContextEnvelopeMissingError`, o una lectura lanza `RequestContextNotOpenError`.

## Compromisos y límites

- **`tenants: []` en un actor de sistema** significa «no actúa por ningún tenant», no «sin acceso». Quien lee decide cómo se acota una escritura de sistema.
- **Sin suplantador en el canal de voz.** El handshake solo conserva los ids de cuenta y de token, así que `impersonatedBy` siempre vale `null` ahí.
- **Los jobs sin sobre fallan.** Un job encolado antes de que su productor adoptara el sobre falla cuando lo toma un worker; vacía las colas antes de desplegar ese cambio.
- **Sin cobertura.** Los seeders, el REPL y los hooks `onApplicationBootstrap` se ejecutan sin contexto. Un consumidor que lea el contexto desde alguno de ellos debe abrir uno antes. Una [escritura auditada](../data-change-auditing/) es uno de esos consumidores, así que un escritor de arranque de una entidad auditada abre un contexto de sistema con `RequestContext.run` y un actor de sistema declarado.
- **Los hooks `@OnWorkerEvent('failed')` no abren contexto propio**, porque se ejecutan fuera de `process()`. Si uno escribe, envuelve esas escrituras en `RequestContext.runFromJob(job.data, fn)`: el registro conserva el actor, los tenants y el id de correlación del job. Un hook que solo escribe en el log se queda fuera del envoltorio.
- **Una petición rechazada por un parser de cuerpo** (por ejemplo un 413) no recibe cabecera de id de correlación, porque el contexto se abre después de los parsers.

## Relacionado

- [Guía: Lleva el contexto de petición al trabajo en segundo plano](../../../guides/backend/carry-the-request-context-into-background-work/)
- [Concepto: Suplantación de cuentas](../account-impersonation/)
- [Concepto: Ámbito de tenant](../tenant-scope/)
- [Concepto: Auditoría de cambios de datos](../data-change-auditing/)
- [Concepto: Errores de base de datos](../database-errors/)
