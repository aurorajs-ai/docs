---
title: Data-change auditing
description: How an audited entity records who changed what, when, before and after, in the same transaction as the change, what is hidden from the record, how long it is kept and how an operator switches it off.
---

## Why this exists

Some installations must answer "who changed this row, when, and what did it say before?". An audit trail that cannot answer reliably is worse than none: a record written after the change and outside its transaction can survive a rollback, or be lost silently when the second write fails.

Catalyst audits at the repository. You declare, in the module YAML, that an entity is audited. From then on every write through its repository leaves one record per affected row, in the **same database transaction** as the write: both commit, or both roll back. Whoever writes (an API call, an internal service, a job, a seeder) makes no difference, and no caller decides per call whether to audit.

This replaces the former `hasAuditing: true` flag, which promised a trail and wrote nothing. It shipped as a breaking change in `@aurorajs.dev/core-back` 7.0.0 and `catalyst-cli` 7.0.0.

## How it works

### The YAML is the only trigger

A module, or a many-to-many pivot, opts in with an `auditing` block. The key lives in [Module YAML keys](../../../reference/module-yaml/#the-auditing-block). The generated repository carries that declaration and injects the `AuditingWriter` port only when `isActive` is `true`. Nothing the caller passes in the write options turns auditing on or off, and the `@Auditing()` parameter decorator no longer exists.

### One transaction for the write and its record

An audited write goes through one helper of the repository base class:

- If the caller already passed a transaction, the helper joins it. An audit failure then aborts the whole unit, because the caller cannot swallow it.
- If not, the helper opens one around the pre-read, the write, the many-to-many link writes and the record insert.

A repository that is not audited keeps its previous path, with no transaction added. An audited write costs one extra insert (all records of a bulk write go in one statement) and the pre-read an update or delete needs to know the previous values.

The port is `AuditingWriter`, an abstract class in `@aurorajs.dev/core-back`. The agent builds the records (delta, exclusions, masking, identity) and the writer only inserts them, so a second implementation of the port cannot skip the masking. The project binds the writer in `@bridges/auditing`; a project that installs an audited module without the auditing bounded context fails at boot naming the missing provider.

### Who made the change

The actor, the impersonator, the tenants and the correlation id come from the [request context](../request-context/), never from the write options:

| Record column | Source |
| --- | --- |
| `actorKind` (`ACCOUNT`, `SYSTEM`, `ANONYMOUS`) and `actorId` | `RequestContext.actor`. Both are null when the context has no actor. |
| `impersonatedBy` | `RequestContext.impersonatedBy`: during an [impersonation](../account-impersonation/), the operator behind the actor. |
| `tenantIds` | `RequestContext.tenants`; an empty list, never null, for a system actor. |
| `correlationId` | `RequestContext.correlationId`: it ties the record to the request or job log. |

A write of an audited entity **outside an open context fails** with `RequestContextNotOpenError` before anything is written. HTTP requests, queue workers and scheduled methods already run inside a context. Seeders and `onApplicationBootstrap` writers of audited entities open a system context first; see [Carry the request context into background work](../../../guides/backend/carry-the-request-context-into-background-work/).

### What a record holds

One record per affected row. `auditableId` is the row `id`, and null only for a composite-key pivot, whose keys appear in the values.

| Event | `oldValue` | `newValue` |
| --- | --- | --- |
| `CREATED`, `BULK_CREATED` | null | the full row |
| `UPDATED`, `BULK_UPDATED` | the changed columns | the changed columns |
| `DELETED`, `BULK_DELETED` | the full row | null |
| `UPSERTED` | null (an upsert does no pre-read) | the resulting row |

The delta is per column: a column whose value differs appears **whole** on both sides, because a fragment of a `jsonb` column can neither be masked per column nor read by a person. An update whose delta is empty after the exclusions writes nothing. A bulk insert or upsert with a conflict target records only the rows it really inserted or changed, so repeating the same seed on every boot writes no records.

The record holds no request body, ip, user agent, params, query or method. They were captured by the legacy mechanism, and they are not part of this one.

### What is hidden

Both lists live in the `auditing` block and name properties of the same entity:

- `excludedFields`: the column never appears in the record, not even as changed.
- `maskedFields`: the column appears, as `"[masked]"` on both sides, when it changed. An unchanged one does not appear.
- Properties typed `secret`, `password` or `encrypted` are **always masked**, whatever the lists say.

Masking is total. A property that stores a secret in a plain type, such as a key-value `value` column that holds the ciphertext of a `SECRET` row, must be listed in `maskedFields`: the framework does not infer it.

### Reading the log

The record lives in the read-only aggregate `auditing/data-change`, which replaces the unused `side-effect` module. Its REST and GraphQL APIs expose only read operations; no create, update or delete exists in any layer, and the admin application shows a list (filterable by model, row id, event, actor and date) and a detail with the values before and after. Reading requires the permission `auditing.dataChange.get`, granted to administrators only. Reads are **not** scoped by tenant: the log is an administrative tool, and a system write has no tenant to scope by.

An index on `(modelName, auditableId, createdAt)` keeps the history of one row cheap to read. The `auditing` bounded context ships inside the `tools` package, so every project with `tools` has it.

### Retention

The key-value key `auditing.retentionDays` (`NUMBER`, seeded with `365`) sets how long a record is kept. A scheduled service runs once a day and deletes the expired records definitively, in batches of 5000 selected and deleted inside the database, one transaction per batch, under an advisory lock so two instances never purge at once. A missing, inactive, non-numeric or lower-than-1 value deletes nothing and logs a warning that names the key. A reboot does not overwrite the value an operator changed. The sibling aggregate `auditing/http-communication` has its own key, `auditing.httpCommunication.retentionDays` (default `30`), purged by a separate daily service; see [HTTP communication monitoring](../http-communication-monitoring/).

### The global switch

`AUDITING_DATA_CHANGE_ENABLED` is an environment variable, default `true`, read once at boot. `false` binds a writer that stores nothing and logs one line saying auditing is off; any other value than `true` or `false` fails the boot, naming the variable. It changes no `auditing` declaration, and the retention purge keeps running.

There is deliberately no key-value switch. An administrator with key-value permission could turn auditing off, change data and turn it on again with no trace, so switching it off requires access to the server.

## When it applies

- A client needs the history of changes to an entity, with actor and values.
- You add an entity that holds sensitive columns and must decide what the log may show.
- You see `RequestContextNotOpenError` from a seeder or a boot hook that writes an audited entity.
- You upgrade a project from `hasAuditing` and `catalyst generate` rejects the old key.

## Trade-offs and limits

- **Writes outside the repository are not audited.** Raw SQL, `db.execute` and database triggers bypass it; auditing them is the developer's responsibility.
- **Every audited write opens or joins a transaction.** The cost is one round trip and one row. With `AUDITING_DATA_CHANGE_ENABLED=false` the repositories still open it and do the pre-read; only the insert disappears.
- **No rollback of recorded changes.** The legacy feature that replayed a record backwards is not part of this one.
- **No partial masking.** A column is either shown or `[masked]`; "last four digits" does not exist. The list form leaves room to add it.
- **The record is immutable.** No API updates or deletes it; only the retention purge removes records.
- **Breaking upgrade.** `AuditingRunner` became `AuditingWriter`, `@Auditing()`, `AuditingMeta` and `RepositoryOptions.auditing` were removed, and `hasAuditing` is rejected by generation. See [Audit a module](../../../guides/backend/audit-a-module/) for the migration.
- **HTTP communication is a sibling record**, not covered here: the aggregate `auditing/http-communication` logs outbound calls of declared integrations, with its own retention key and switch. See [HTTP communication monitoring](../http-communication-monitoring/).

## Related

- [How-to: Audit a module](../../../guides/backend/audit-a-module/)
- [Reference: Module YAML keys](../../../reference/module-yaml/#the-auditing-block)
- [Reference: Package manifest, `AUDITING_DATA_CHANGE_ENABLED`](../../../reference/package-manifest/#environment-variables-written-by-a-package)
- [Concept: Request context](../request-context/)
- [Concept: Backend module scaffolding](../module-scaffolding/)
