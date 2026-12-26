---
title: HTTP communication monitoring
description: How an integration that calls an external system opts in to a record of what it sent and received, what each capture level stores, what is masked, how the write never slows the call, and how long the record is kept.
---

## Why this exists

A client that integrates Aurora Catalyst with SAP, a mailbox or an AI provider must be able to answer "what did we send to that system, and what did it answer?" from the application, not from a server log. An outbound call that leaves no trace cannot be diagnosed after the fact.

Catalyst records outbound HTTP calls of the integrations that **declare** themselves. A call made through any other client leaves nothing: there is no global interceptor and no table of URLs that decides what is monitored. The developer who knows which system a client talks to declares it, in the place where that client is created.

## How it works

### The declaration and the monitor

The contract is the token `AUDITING_HTTP_MONITOR`, declared in the scaffold (`@aurora/modules/http-monitor/`) so that scaffold code, such as the mailbox adapters, can use it with no package installed. The implementation belongs to the `auditing` bounded context and ships inside the `tools` package; a bridges provider binds one to the other. The pattern is the same as `ACCOUNT_LOADER` in [Cross-bounded-context ports](../cross-bounded-context-ports/).

A consumer injects the monitor and asks it for a client, passing a declaration:

| Declaration field | Meaning |
| --- | --- |
| `system` | Name of the external system, in kebab-case, up to 63 characters. It is the filter of the screen. |
| `level` | `METADATA` or `PAYLOAD`. |
| `maskedBodyFields` | Optional list of body keys whose value is replaced by `"[masked]"`. |

The monitor offers three operations:

- `createHttpService(declaration)` returns an axios instance wrapped as a Nest `HttpService`.
- `createFetch(declaration)` returns a function with the `fetch` signature, for code that calls the global `fetch` and for SDKs that accept a custom one (the Anthropic and OpenAI clients do).
- `withBusinessKey(key, fn)` runs `fn` in a scope: every monitored call made inside it carries that key.

An invalid declaration (an empty or non-kebab `system`, an unknown level) throws when the client is created, which is at boot, where the mistake is born. The client is created once per consumer, never per call. The declarations that ship today are `sap`, `google`, `microsoft-graph`, `anthropic` and `openai-compatible`.

### What each level stores

| Level | Stored |
| --- | --- |
| `METADATA` | System, method, URL, status, duration, error, identity (actor, impersonator, tenants, correlation id) and business key. No headers and no bodies. |
| `PAYLOAD` | All of the above, plus request and response headers and request and response bodies. |

The AI integrations use `METADATA` on purpose: their prompts and answers are already stored, with their own permission and retention, by the module that owns them. Microsoft Graph uses `PAYLOAD` and masks `client_secret`, `access_token` and `refresh_token`; Google uses `METADATA`.

### Masking, truncation and the fail-closed rule

At `PAYLOAD` level the body goes through three steps, in this order:

1. **Classify** by content type: JSON, form, other text or binary. A binary body stores only its size.
2. **Mask.** In JSON (at any depth) and in form bodies, the value of each declared key is replaced by `"[masked]"`. Matching is by exact, case-sensitive key name. Headers `authorization`, `proxy-authorization`, `cookie`, `set-cookie` and `x-api-key` are always `[masked]`, with no declaration needed.
3. **Truncate** to 64 KiB, on a character boundary. The original size and a `truncated` flag are kept.

A text body above 8 MiB is not stored at all: the body is null, the size is recorded and the flag is true.

The rule is **fail closed**: when the declaration lists fields and a body cannot be masked by key (free text, JSON that does not parse or is too deeply nested, text that cannot be decoded) and its text contains a declared field name, the body is not stored. It is saved as null, with its size and the flag true. A body that names no declared field is stored as received. The detail screen tells apart "not stored", "not captured" (a `METADATA` call) and "no body".

### Who made the call, and the business key

The identity comes from the [request context](../request-context/) at the start of the call. A call made with **no open context is not recorded** and logs one warning naming the system; the fix is at the caller, which opens a context (`@WithSystemContext` on a cron, `RequestContext.runFromJob` in a worker).

The business key (up to 255 characters) is an ambient scope owned by the monitor. It reaches every call made inside `withBusinessKey`, SDK internals included, which is why it is not a parameter of each call. The cost is that it is implicit: a callback that outlives the scope, such as a timer scheduled earlier, keeps the key it started with or loses it.

### The write never slows the call

Capture is separate from the real call. The interceptor takes what it needs and defers serialization, masking and truncation. Records go to a bounded in-memory buffer (5000 records or 32 MiB of bodies) that a recorder flushes every 2 seconds, or as soon as 100 records are waiting, in inserts of 100 rows over one connection. A failure to capture or write is logged and never reaches the caller. A full buffer drops records and logs one warning per interval. A failed insert is not retried.

### Reading, retention and the switch

The record lives in the read-only aggregate `auditing/http-communication`: no API creates, updates or deletes it. Reading requires the permission `auditing.httpCommunication.get`, granted to administrators only and not scoped by tenant. The list is ordered by write order, newest first, can be filtered by system, and its search matches the **business key only**: any other column would return records that merely mention the term in a URL or an error.

The key-value key `auditing.httpCommunication.retentionDays` (`NUMBER`, seeded with `30`) sets how long a record is kept. A daily scheduled service deletes the expired records in batches under an advisory lock. A missing or invalid value deletes nothing and logs a warning that names the key. It is independent of `auditing.retentionDays`, which governs [data-change auditing](../data-change-auditing/).

`AUDITING_HTTP_COMMUNICATION_ENABLED` is read once at boot, and the retention purge keeps running whatever its value. It is described in [Package manifest](../../../reference/package-manifest/#environment-variables-written-by-a-package). It is separate from `AUDITING_DATA_CHANGE_ENABLED` on purpose: switching off a diagnostics log must not switch off the who-changed-what log, nor the reverse.

## When it applies

- A client must be able to see, from the admin application, what was exchanged with SAP, a mailbox provider or an AI service.
- You add an integration that calls an external system and want it to leave a record.
- You see the warning `HTTP call of system '<system>' not recorded: no request context open`.

## Trade-offs and limits

- **Only declared clients are recorded.** Raw axios, a `fetch` that is not created by the monitor, incoming requests and internal loopback calls leave nothing. Declaring them is the developer's responsibility.
- **Never mutate `response.data` of a monitored `HttpService` in place.** The axios capture runs in `setImmediate`, after the caller's continuation, so the record would show the mutated value and not what came over the wire. For the same reason the recorded size is that of the captured text, not of the wire bytes.
- **A SIGTERM before the flush loses the buffer**, at most one interval of records. The application does not enable shutdown hooks, so the final flush runs only on `app.close()` (tests and the REPL).
- **Obfuscated field names are a residual masking risk.** The name check is literal on the decoded text: a deliberately disguised name inside an unstructured body, or a name embedded in other keys, is not detected. A new integration that declares `PAYLOAD` must check that none of its bodies or URL query strings carries a secret in a form the rules do not cover.
- **`PAYLOAD` stores personal data**, such as e-mail content. Reading is limited to administrators and the record is purged after 30 days by default.
- **No reprocessing and no retry.** The record is a diagnostic log, not a queue.

## Related

- [How-to: Monitor an HTTP integration](../../../guides/backend/monitor-an-http-integration/)
- [Concept: Data-change auditing](../data-change-auditing/)
- [Concept: Cross-bounded-context ports](../cross-bounded-context-ports/)
- [Concept: Mailbox catalog and reader port](../mailbox/)
- [Concept: Request context](../request-context/)
- [Reference: Package manifest, `AUDITING_HTTP_COMMUNICATION_ENABLED`](../../../reference/package-manifest/#environment-variables-written-by-a-package)
