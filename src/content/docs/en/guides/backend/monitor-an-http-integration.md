---
title: Monitor an HTTP integration
description: Declare an integration, create its monitored client, group calls under a business key, grant read access and check the record of what was sent and received.
---

## Goal

Make the outbound calls of one integration leave a record you can read in the admin application, with the sensitive fields hidden.

## Before you start

- Your project has the `tools` package, which ships the `auditing` bounded context and binds `AUDITING_HTTP_MONITOR`. Without a provider bound, a consumer that injects the token fails at boot naming it.
- `AUDITING_HTTP_COMMUNICATION_ENABLED` is absent or `true`.
- The code that makes the call runs inside a [request context](../carry-the-request-context-into-background-work/): an HTTP request, a worker, or a cron with `@WithSystemContext`.

## Steps

1. **Declare the integration** in a `*.declaration.ts` file beside its consumer.

   ```ts
   export const SAP_HTTP_MONITOR_DECLARATION: HttpMonitorDeclaration = {
     system: 'sap', // kebab-case, up to 63 characters
     level: 'PAYLOAD', // 'METADATA' stores no headers and no bodies
     maskedBodyFields: ['access_token'], // exact, case-sensitive body keys
   };
   ```

   Pick `METADATA` when the payload already lives elsewhere, or when it could carry personal data you do not need. List in `maskedBodyFields` every body key that can hold a secret.

2. **Inject the monitor and create the client once**, in the constructor. Bounded-context consumers import the token from `@bridges/auditing/http-communication/index.js`; scaffold code imports it from `@aurora/modules`.

   ```ts
   constructor(@Inject(AUDITING_HTTP_MONITOR) monitor: HttpMonitor) {
     this.http = monitor.createHttpService(SAP_HTTP_MONITOR_DECLARATION);
   }
   ```

   For an SDK or code that uses the global `fetch`, pass `monitor.createFetch(...)` instead:

   ```ts
   new Anthropic({ fetch: monitor.createFetch({ system: 'anthropic', level: 'METADATA' }) });
   ```

   Stop injecting `HttpService` for that integration: a call through any other client is not recorded. Per-request options such as `httpsAgent`, `auth` and `timeout` keep working, and credentials passed through `auth` are never stored.

3. **Group related calls under a business key** when you want to find them by a business identifier, such as a shipment number.

   ```ts
   await this.monitor.withBusinessKey(shipmentKey, () => this.push(shipment));
   ```

   The key must have 1 to 255 characters or the call throws. Every monitored call made inside the callback carries it.

4. **Do not mutate the response in place.** Treat `response.data` of a monitored `HttpService` as read-only: copy it before changing it.

5. **Grant the read permission.** Assign `auditing.httpCommunication.get` to the roles that may read the log. Granting it to roles is manual, as with other permissions; it is seeded for administrators only.

## Verify it worked

Make one call and wait a few seconds: records are flushed every 2 seconds, or as soon as 100 are waiting. Open the HTTP communication list in the auditing area of the admin application. You should see one row with your `system`, the method, the status, the duration and, if you used one, the business key. Search by business key, or filter by system. Open the detail: a `PAYLOAD` call shows headers with `[masked]` values and the bodies.

## Troubleshooting

- **No row appears and the log says `HTTP call of system '<system>' not recorded: no request context open`.** The caller has no request context. Open one at the caller: `@WithSystemContext` on a cron, `RequestContext.runFromJob` in a worker.
- **The body shows "not stored".** The body is above 8 MiB, or the declaration lists fields and the body names one of them without being maskable by key. Make the integration send JSON or a form, or accept that this body is not kept.
- **The application fails at boot naming `AUDITING_HTTP_MONITOR`.** The project does not bind the provider: the `tools` package is not installed, or a consumer was added without it.
- **The application fails at boot naming `AUDITING_HTTP_COMMUNICATION_ENABLED`.** The value is neither `true` nor `false`.
- **The record shows a value your code changed.** You mutated `response.data` in place; see step 4.

## Related

- [Concept: HTTP communication monitoring](../../../concepts/backend/http-communication-monitoring/)
- [Concept: Cross-bounded-context ports](../../../concepts/backend/cross-bounded-context-ports/)
- [Reference: Package manifest, `AUDITING_HTTP_COMMUNICATION_ENABLED`](../../../reference/package-manifest/#environment-variables-written-by-a-package)
