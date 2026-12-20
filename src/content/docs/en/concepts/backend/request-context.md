---
title: Request context
description: The asynchronous context that tells any layer who acts, on whose behalf, on which tenants and under which correlation id, and how each entry point opens or inherits it.
---

## Why this exists

Code deep in the stack often needs to know who is acting: an audit writer, an outbound-call monitor, a log line. Threading the account, the impersonator and the tenants through every signature is noisy, and it fails silently the moment one layer forgets a parameter. Background work is worse: a queue worker, a cron or a listener starts with no caller at all.

The request context solves it once. Every unit of work (an HTTP request, a queued job, a scheduled run, a WebSocket turn) runs inside an asynchronous context, and any layer reads it without receiving it by parameter.

## How it works

`RequestContext` is a static facade, exported by `@aurorajs.dev/core-back`, over one `AsyncLocalStorage`. Callers use the facade and never touch the storage. An open context holds exactly four values:

| Read | Type | Meaning |
| --- | --- | --- |
| `RequestContext.actor` | `{ kind, id } \| null` | Who acts. `kind` is `account`, `system` or `anonymous` (`REQUEST_CONTEXT_ACTOR_KIND`). |
| `RequestContext.impersonatedBy` | `string \| null` | Id of the real account behind an [impersonation](../account-impersonation/). |
| `RequestContext.tenants` | `readonly string[]` | Tenant ids of the actor; always a list, `[]` when there is none. |
| `RequestContext.correlationId` | `string` | Trace key of the unit of work. It is never an authorization input. |

It holds no database transaction and no business data. Transactions keep travelling by parameter.

### A read outside a context throws

Every read, outside an open context, throws `RequestContextNotOpenError`. There is no default actor, no invented correlation id and no `isOpen()`: a unit of work that never opened a context is a wiring bug, and the throw makes it visible. Code that never reads the context runs without one.

### HTTP requests

Each REST and GraphQL request runs in its own context, opened by a middleware that `CoreModule.forRoot` registers. The context starts with `actor: null`, `impersonatedBy: null` and `tenants: []`. The authentication guard then copies the authenticated account into it:

- A normal token: actor `{ kind: account, id }`, the account's tenants, `impersonatedBy: null`.
- An impersonation token: the actor is the target account and `impersonatedBy` is the operator.
- `OAUTH_STRATEGY=none`: actor `{ kind: anonymous, id: 'anonymous' }` and no tenants.
- An endpoint without `@Auth`, or a rejected token: the actor stays `null`. An open context with no actor is valid.

The account stays the source of truth; the context is a copy taken when the guard runs.

### The `x-correlation-id` header

The request adopts the incoming `x-correlation-id` header when it is a single value of 1 to 128 characters from `A-Z a-z 0-9 . _ : -`. Otherwise (absent, repeated, too long, any other character) it generates a UUID. The response always carries the value in use in its own `x-correlation-id` header. An invalid value is replaced, not rejected, so a client is never refused over a tracing header. The restricted alphabet also means the echoed value can never split a header or inject a log line.

### Queued jobs

A job crosses a process boundary, so the context travels inside the job data, under the reserved key `__requestContext`: the correlation id, the actor, the impersonator and the tenants of the producer.

- The producer wraps its data with `RequestContext.toJobData(data)`. It snapshots the context at enqueue time and throws outside a context.
- The worker runs the job inside `RequestContext.runFromJob(job.data, fn)`. A job without a valid envelope fails with `RequestContextEnvelopeMissingError` before `fn` runs. The worker never substitutes a system actor.
- A repeatable job scheduler stores one template that every run copies, so it must not capture the current context. `RequestContext.toScheduledJobData(data, systemActorId)` writes a system actor, `tenants: []` and a `null` correlation id, and each run gets its own generated id.

A snapshot is the context of the producer at that moment: a role change between enqueue and run is not reflected.

### Scheduled methods

A method decorated with `@Cron` or `@Interval` has no caller. `@WithSystemContext('<bounded-context>.<job>')` runs it in a new context whose actor is `{ kind: system, id }`, with `tenants: []` and a new correlation id per execution. The framework never wraps a scheduled method that does not declare it. Jobs a cron enqueues carry the cron's context.

### Event listeners

An `@OnEvent` listener inherits the emitter's context, because the listener runs inside the emitter's asynchronous call, including with EventEmitter2's `async` option. Inheritance breaks only when the work leaves the process through a queue, and that path is the envelope.

### The voice WebSocket

Each `voice:phrase` turn runs in a new context whose actor is the account reasserted for that message, with a fresh correlation id per turn. A message that writes nothing, such as `voice:cancel-speech`, gets no context.

## When it applies

- You write code that must know who is acting (an audit writer, a monitor) and you want to read it from any layer.
- You add a BullMQ producer or worker, a `@Cron` or `@Interval` method, or a WebSocket gateway.
- A worker fails with `RequestContextEnvelopeMissingError`, or a read throws `RequestContextNotOpenError`.

## Trade-offs and limits

- **`tenants: []` on a system actor** means "not acting for a tenant", not "no access". How a system write is scoped is up to the reader.
- **No impersonator on the voice channel.** The handshake keeps only the account and token ids, so `impersonatedBy` always reads `null` there.
- **Jobs without an envelope fail.** A job enqueued before a producer adopted the envelope fails when a worker takes it, so drain the queues before deploying that change.
- **Not covered.** Seeders, the REPL and `onApplicationBootstrap` hooks run without a context. A consumer that reads the context from any of them must open one there first. An [audited write](../data-change-auditing/) is such a consumer, so a boot-time writer of an audited entity opens a system context with `RequestContext.run` and a declared system actor.
- **`@OnWorkerEvent('failed')` hooks open no context of their own**, because they run outside `process()`. When one writes, wrap those writes in `RequestContext.runFromJob(job.data, fn)`: the record keeps the actor, tenants and correlation id of the job. A hook that only logs stays outside the wrapper.
- **A request rejected by a body parser** (for example a 413) gets no correlation id header, because the context opens after the parsers.

## Related

- [How-to: Carry the request context into background work](../../../guides/backend/carry-the-request-context-into-background-work/)
- [Concept: Account impersonation](../account-impersonation/)
- [Concept: Tenant scope](../tenant-scope/)
- [Concept: Data-change auditing](../data-change-auditing/)
- [Concept: Database errors](../database-errors/)
