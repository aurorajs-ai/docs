---
title: Audit a module
description: Declare the auditing block on a module or a pivot, hide its sensitive columns, regenerate, grant read access and migrate a project that still uses hasAuditing.
---

## Goal

Record every write of an entity in the data-change log, with the sensitive columns hidden, and migrate a module that still declares `hasAuditing`.

## Before you start

- Your project uses `@aurorajs.dev/core-back` 7.0.0 and `catalyst-cli` 7.0.0 or later, and has the `tools` package, which ships the `auditing` bounded context.
- Read [Data-change auditing](../../../concepts/backend/data-change-auditing/) for what a record holds and why the write and its record share a transaction.

## Steps

1. **Declare the block in the module YAML.** `isActive` is the only required key.

   ```yaml
   # blueprint/clinic/patient.module.yaml
   auditing:
     isActive: true
     excludedFields: [diagnosis]   # never appears in the record
     maskedFields: [insuranceNumber] # appears as "[masked]" when it changes
   ```

   Properties typed `secret`, `password` or `encrypted` are always masked: do not list them. List a column that stores a secret in a plain type, such as `varchar`.

2. **Audit a many-to-many link when you need its history.** The pivot declares its own block, and the parent module's declaration says nothing about it:

   ```yaml
   aggregateProperties:
     - name: roles
       type: relationship
       relationship:
         type: many-to-many
         pivot:
           moduleName: patient-role
           auditing:
             isActive: true
   ```

   The parent repository then records each link it inserts or removes as a `BULK_CREATED` or `BULK_DELETED` record of the pivot aggregate.

3. **Regenerate the module.**

   ```bash
   catalyst generate back module --name=clinic/patient --force
   ```

   The repository now injects `AuditingWriter` and carries the lists. If a hand-edited repository produces a `.origin`, accept the hunks about the writer and the audit declaration and leave the rest. See [Backend module scaffolding](../../../concepts/backend/module-scaffolding/#lockfile-and-origin-files).

4. **Open a context for every boot-time writer.** A seeder or an `onApplicationBootstrap` hook that writes the entity runs without a request context, so wrap it:

   ```ts
   await RequestContext.run(
     { correlationId: randomUUID(), actor: { kind: 'system', id: 'clinic.seeder' }, impersonatedBy: null, tenants: [] },
     () => this.repository.insert(rows),
   );
   ```

   Requests, queue workers and `@Cron` methods with `@WithSystemContext` need nothing. See [Carry the request context into background work](../carry-the-request-context-into-background-work/).

5. **Grant the read permission.** The records are read through `auditing/data-change` with the permission `auditing.dataChange.get`, seeded for administrators. Give it to any other role that must see the log.

### Migrate a module that declares `hasAuditing`

1. **Upgrade** `@aurorajs.dev/core-back` and the CLI to 7.0.0.
2. **Replace the key.** `catalyst generate` now fails on `hasAuditing` and names the module and the replacement:

   | Before | After |
   | --- | --- |
   | `hasAuditing: true` | `auditing:` with `isActive: true` |
   | `hasAuditing: false` | remove the key |

   Do the same on every `pivot` block. Add `excludedFields` and `maskedFields` where a column must not reach the log.
3. **Regenerate** every module you changed, as in step 3.
4. **Fix the compile errors.** `@Auditing()`, `AuditingMeta`, `AuditingAccount`, `RepositoryOptions.auditing` and `AuditingRunner` no longer exist. Remove each `repositoryOptions: { auditing }` your code passes; the type checker lists them. A custom binding of `AuditingRunner` becomes the generated `AuditingWriter` binding, and nothing replaces the old no-op.
5. **Apply the migration.** The release adds the table `auditing_data_change`; make sure the migration that creates it is applied, as in [Manage schema migrations](../manage-schema-migrations/).

## Verify it worked

- Update an audited row through the API, then open the data-change list in the admin application: one `UPDATED` record, with the old and new value of the changed columns, your account as actor and the `correlationId` of the request.
- Make the write fail after the update inside a transaction you control: no record exists.
- A column in `maskedFields` shows `[masked]`; one in `excludedFields` is absent.

## Troubleshooting

**`declares the legacy "hasAuditing" key`.** Replace the key as in the migration table.

**`lists "<name>" in "auditing.maskedFields", but ...`.** Every name must be a property of the same definition that maps to a column. A relationship, an unknown name or a name listed in both lists stops generation before any file is written.

**`RequestContextNotOpenError` when the app boots.** A seeder or boot hook writes an audited entity with no context. Wrap it as in step 4.

**Nothing is recorded.** Check the boot log for the line saying data-change auditing is disabled: `AUDITING_DATA_CHANGE_ENABLED=false` switches it off for every repository. See [Package manifest reference](../../../reference/package-manifest/#environment-variables-written-by-a-package).

**The editor flags the `auditing` key.** The `auditing` block belongs to the module grammar `aurora-3.0.json`. Until the SchemaStore pull request that publishes it is merged, editors that read the schema from SchemaStore validate against the previous version; generation does not depend on it.

## Related

- [Concept: Data-change auditing](../../../concepts/backend/data-change-auditing/)
- [Reference: Module YAML keys](../../../reference/module-yaml/#the-auditing-block)
- [How-to: Carry the request context into background work](../carry-the-request-context-into-background-work/)
