---
title: Database errors
description: What a client receives when a query fails, what the server log keeps, and how the correlation id connects the two.
---

## Why this exists

A database error carries the SQL text, the bound parameters and the driver's own message. Sent to a client, it reveals table and column names and may include row data, such as a hash, a token or an email address. It also tells the user nothing they can act on.

So the two audiences get different answers. The client receives a generic message with a reference. The server log receives the technical detail under that same reference.

## How it works

`DatabaseExceptionFilter`, exported by `@aurorajs.dev/core-back`, is registered once for the whole application in `backend/src/@aurora/core.module.ts`. It covers REST and GraphQL, and catches two classes and nothing else: Drizzle's `DrizzleQueryError` and the `DatabaseError` of `pg`, for queries sent straight to the pool.

### What the client receives

| Cause | Status | `translation` |
| --- | --- | --- |
| A malformed value (Postgres code `22P02`), such as a text that is not a UUID sent as an id | `400` | `Errors.DatabaseInvalidInput` |
| Any other database error | `500` | `Errors.DatabaseError` |

A REST response has this body:

```json
{
  "statusCode": 500,
  "error": "Internal Server Error",
  "message": "The operation could not be completed. See the server log for detail.",
  "translation": "Errors.DatabaseError",
  "params": { "correlationId": "6f1c0f5e-3c0b-4c55-9d0e-0f6f0a0f7a11" }
}
```

In GraphQL the same object is in `extensions.originalError`. The admin application translates the key and shows the correlation id as a reference the user can pass on.

### What the log keeps

The log entry starts with the correlation id in brackets. It then holds the Postgres code, the schema, table, column, constraint and routine when the driver reports them, the SQL with its `$1` placeholders, and the stack frames:

```text
[6f1c0f5e-3c0b-4c55-9d0e-0f6f0a0f7a11] database error code=23503 schema=public table=iam_permission_role constraint=… query=insert into …
```

The values are left out on purpose, and so are the driver's message and detail, because they repeat them. To find the entry of a reported error, search the log for its reference. The [request context](../request-context/) provides the id, so it equals the `x-correlation-id` header of the response.

### Business errors stay where the rule is

The filter never turns a database error into a business message. When a failure means something to the user, the code that knows the rule checks it and throws an `HttpException` with its own `translation`. Deleting an account that still has a user, for example, answers `409` with `iam.error.accountHasUser` before any query could break the foreign key. A duplicated unique value is also answered apart: the repository turns it into a `409` with `Errors.UniqueConstraint`.

## When it applies

- A user reports an error with a reference, and you need its cause.
- A query you wrote fails, and the response says only that the operation could not be completed.
- You design an operation that a constraint can reject, and the user must understand why.

## Trade-offs and limits

- **The log does not show the values.** To reproduce a failure you need the input from another source.
- **A foreign key violation is a `500`.** If a user can cause it in normal use, check the rule in the handler and throw a business error.
- **Do not wrap database errors in a repository.** Code that handles a specific Postgres code reads `error.cause.code` from the original error.
- **Only requests pass through the filter.** A queue worker, a cron or a seeder reports its own errors.

## Related

- [Concept: Request context](../request-context/)
- [Concept: Authentication strategies](../authentication-strategies/)
