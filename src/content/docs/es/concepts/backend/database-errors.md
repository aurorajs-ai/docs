---
title: Errores de base de datos
description: Qué recibe el cliente cuando falla una consulta, qué guarda el log del servidor y cómo el id de correlación une las dos partes.
---

## Por qué existe

Un error de base de datos lleva el texto SQL, los parámetros y el mensaje del driver. Si llega al cliente, revela nombres de tablas y columnas, y puede incluir datos de una fila: un hash, un token o un correo. Además, al usuario no le dice nada que pueda resolver.

Por eso cada parte recibe una respuesta distinta. El cliente recibe un mensaje genérico con una referencia. El log del servidor recibe el detalle técnico con esa misma referencia.

## Cómo funciona

`DatabaseExceptionFilter`, que exporta `@aurorajs.dev/core-back`, se registra una sola vez para toda la aplicación en `backend/src/@aurora/core.module.ts`. Cubre REST y GraphQL, y captura solo dos clases: `DrizzleQueryError`, de Drizzle, y `DatabaseError`, de `pg`, para las consultas que van directas al pool.

### Qué recibe el cliente

| Causa | Estado | `translation` |
| --- | --- | --- |
| Un valor mal formado (código `22P02` de Postgres), como un texto que no es un UUID enviado como id | `400` | `Errors.DatabaseInvalidInput` |
| Cualquier otro error de base de datos | `500` | `Errors.DatabaseError` |

Una respuesta REST tiene este cuerpo:

```json
{
  "statusCode": 500,
  "error": "Internal Server Error",
  "message": "The operation could not be completed. See the server log for detail.",
  "translation": "Errors.DatabaseError",
  "params": { "correlationId": "6f1c0f5e-3c0b-4c55-9d0e-0f6f0a0f7a11" }
}
```

En GraphQL, el mismo objeto está en `extensions.originalError`. La aplicación de administración traduce la clave y muestra el id de correlación como una referencia que el usuario puede comunicar.

### Qué guarda el log

La entrada del log empieza por el id de correlación entre corchetes. Después lleva el código de Postgres; el esquema, la tabla, la columna, la restricción y la rutina, si el driver los indica; el SQL con sus marcadores `$1`, y las líneas de la pila:

```text
[6f1c0f5e-3c0b-4c55-9d0e-0f6f0a0f7a11] database error code=23503 schema=public table=iam_permission_role constraint=… query=insert into …
```

Los valores se omiten a propósito. También se omiten el mensaje y el detalle del driver, porque los repiten. Para encontrar la entrada de un error que te comunican, busca su referencia en el log. El id sale del [contexto de petición](../request-context/), así que coincide con la cabecera `x-correlation-id` de la respuesta.

### Los errores de negocio se quedan donde está la regla

El filtro nunca convierte un error de base de datos en un mensaje de negocio. Cuando el fallo significa algo para el usuario, el código que conoce la regla la comprueba y lanza una `HttpException` con su propia `translation`. Por ejemplo, borrar una cuenta que todavía tiene usuario responde `409` con `iam.error.accountHasUser`, antes de que una consulta pueda romper la clave foránea. Un valor único duplicado también tiene su respuesta: el repositorio lo convierte en un `409` con `Errors.UniqueConstraint`.

## Cuándo aplica

- Un usuario comunica un error con una referencia y necesitas la causa.
- Falla una consulta que has escrito y la respuesta solo dice que la operación no se pudo completar.
- Diseñas una operación que una restricción puede rechazar y el usuario debe entender el motivo.

## Contrapartidas y límites

- **El log no muestra los valores.** Para reproducir un fallo necesitas obtener la entrada por otra vía.
- **Una violación de clave foránea es un `500`.** Si un usuario puede provocarla en un uso normal, comprueba la regla en el handler y lanza un error de negocio.
- **No envuelvas los errores de base de datos en un repositorio.** El código que trata un código concreto de Postgres lee `error.cause.code` del error original.
- **Solo las peticiones pasan por el filtro.** Un worker de cola, un cron o un seeder informa de sus propios errores.

## Relacionado

- [Concepto: Contexto de petición](../request-context/)
- [Concepto: Estrategias de autenticación](../authentication-strategies/)
