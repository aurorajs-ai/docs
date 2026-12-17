---
title: Carry the request context into background work
description: Give a BullMQ worker and producer, a job scheduler, a cron, an event listener and a WebSocket turn the request context they need, and read it from any layer.
---

## Goal

Make every entry point of your code open or inherit a request context, so any layer can read who acts, the tenants and the correlation id.

## Before you start

- Your backend uses `@aurorajs.dev/core-back` 6.4.0 or later.
- HTTP needs nothing from you: `CoreModule.forRoot` registers the middleware and the authentication guard fills the actor. A test module that composes its own modules, without `CoreModule`, imports `RequestContextModule` itself.
- Read [Request context](../../../concepts/backend/request-context/) for what the context holds.

## Steps

1. **Read the context.** From any layer, inside an open context:

   ```ts
   import { RequestContext } from '@aurorajs.dev/core-back';

   const actor = RequestContext.actor; // { kind, id } | null
   const impersonatedBy = RequestContext.impersonatedBy; // string | null
   const tenants = RequestContext.tenants; // readonly string[]
   const correlationId = RequestContext.correlationId; // string
   ```

2. **Wrap the data of every job you enqueue.** The producer must run inside a context.

   ```ts
   await this.queue.add('my-job', RequestContext.toJobData({ id }), options);
   ```

3. **Run the worker body inside the job's context.**

   ```ts
   async process(job: Job<MyJobData>): Promise<void> {
     return RequestContext.runFromJob(job.data, () => this.service.handle(job.data));
   }
   ```

4. **Declare a system actor on a job scheduler.** Use `toScheduledJobData` in the template, never `toJobData`.

   ```ts
   await queue.upsertJobScheduler(id, repeat, {
     name: 'pull',
     data: RequestContext.toScheduledJobData({}, 'sap-integration.sap-pull'),
   });
   ```

5. **Declare a system actor on each `@Cron` and `@Interval` method.** The id is `<bounded-context>.<job>`. Decorator order does not matter.

   ```ts
   @Cron(CronExpression.EVERY_HOUR)
   @WithSystemContext('o-auth.token-retention')
   async purge(): Promise<void> { … }
   ```

6. **In a WebSocket gateway, open a context per turn** with `RequestContext.run(seed, fn)` once the account is authenticated, with a fresh correlation id per turn. The seed is `{ correlationId, actor, impersonatedBy, tenants }`.

7. **Leave event listeners alone.** An `@OnEvent` listener inherits the emitter's context.

8. **Wrap the writes of a `@OnWorkerEvent('failed')` hook.** The hook runs outside `process()`, so it has no context. Restore the job's own with `runFromJob`:

   ```ts
   @OnWorkerEvent('failed')
   async onFailed(job: Job<MyJobData>, error: Error): Promise<void> {
     this.logger.error(error.message); // log-only: no context needed
     await RequestContext.runFromJob(job.data, () => this.service.markDead(job.data.id));
   }
   ```

9. **If you update the data of a job, keep the envelope.** `updateData` replaces the whole data object: include the `__requestContext` key, for example by spreading the previous `job.data`, or the next attempt fails.

## Verify it worked

- A request answers with an `x-correlation-id` header. Send your own, such as `x-correlation-id: order-2026_000123`, and the response echoes it.
- Log `RequestContext.correlationId` in a worker: it equals the id of the request that enqueued the job.
- A cron run reads `RequestContext.actor` as `{ kind: 'system', id: '<bounded-context>.<job>' }`.

## Troubleshooting

**`RequestContextNotOpenError`.** The code runs outside any context: a seeder, the REPL, an `onApplicationBootstrap` hook, or a producer called from none of the entry points above. Open one there with `RequestContext.run`, or move the call into a covered entry point. A `@OnWorkerEvent('failed')` hook that writes is covered by step 8: wrap its writes in `RequestContext.runFromJob(job.data, fn)`.

This matters most when the write is audited: an [audited](../../../concepts/backend/data-change-auditing/) repository throws this error before it writes anything, so a boot-time seeder of an audited entity must open a system context first.

**`RequestContextEnvelopeMissingError`.** The job data has no valid `__requestContext`. Wrap it with `toJobData` or `toScheduledJobData` at the producer, or keep the key when you call `updateData`. A job enqueued before the envelope existed also fails: drain the queues before deploying.

**A cron never runs after adding `@WithSystemContext`.** It should not happen: the decorator copies the metadata `@nestjs/schedule` reads. Check that the method also has `@Cron` or `@Interval`.

## Related

- [Concept: Request context](../../../concepts/backend/request-context/)
- [How-to: Declare a bounded context's queues](../declare-bc-queues/)
- [Concept: Data-change auditing](../../../concepts/backend/data-change-auditing/)
