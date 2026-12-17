---
title: Module YAML keys
description: Reference for the keys of a *.module.yaml that decide writability, tenant scope, relationship constraints, form hints and string-list widgets, with the errors generation raises for invalid combinations.
---

This page documents the keys of `blueprint/<bounded-context>/<module>.module.yaml` that change what the generator emits for writability, tenant scope, relationships and form widgets. It is not the whole grammar. For the reasoning behind a key, follow the link in its row.

The file name is always `<module>.module.yaml`, one per module, directly inside a bounded context folder of `blueprint/`. Editors that use [SchemaStore](https://www.schemastore.org/) validate the file against the module JSON schema when its path matches `**/blueprint/*/*.module.yaml`.

## Module keys

| Key | Type | Effect |
| --- | --- | --- |
| `hasOAuth` | boolean | Generated endpoints require an authenticated account. Required by `hasTenant`. |
| `hasTenant` | boolean | Generated reads and writes are scoped to the caller's tenants. See [Tenant scope](../../concepts/backend/tenant-scope/). |
| `hasCustomFields` | boolean | Opts the aggregate into runtime custom fields. See the [custom fields reference](../custom-fields/). |
| `excludedOperations` | list | Operations the generator does not emit. See [Exclude CLI-generated APIs from a module](../../guides/backend/exclude-generated-apis/). |
| `auditing` | map | Records every write of the aggregate in the data-change log. Replaces `hasAuditing`. See [The `auditing` block](#the-auditing-block). |
| `hasMcp` | boolean | Exposes the module, read-only, through the MCP server of the `mcp` package. The generated field schema carries the property descriptions and an MCP module entry, registered in `project.composition.ts`. Without it, the field schema is unchanged. See [Expose modules to Claude through MCP](../../guides/backend/expose-modules-through-mcp/). |

`hasMcp` must be a literal boolean, or the load fails naming the module. A module that declares `hasMcp: true` and lists `paginate` in `excludedOperations` fails generation with `[mcp-requires-paginate ERROR]` before any file is written. The flag reaches only the module that declares it, never its children.

## The `auditing` block

Declared on the module, and on the `pivot` of a many-to-many relationship. An absent block means the entity is not audited, and `isActive: false` generates the same output as an absent block. The reasoning is in [Data-change auditing](../../concepts/backend/data-change-auditing/), the procedure in [Audit a module](../../guides/backend/audit-a-module/).

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `isActive` | boolean | required | `true` generates the repository with the `AuditingWriter` port and the declaration below. Must be a literal boolean. |
| `excludedFields` | list of property names | `[]` | The column never appears in the record, not even as changed. |
| `maskedFields` | list of property names | `[]` | The column appears as `"[masked]"` on both sides when it changed. |

```yaml
auditing:
  isActive: true
  excludedFields: [diagnosis]
  maskedFields: [cardNumber]
```

Properties typed `secret`, `password` or `encrypted` are always masked, listed or not. A column that holds a secret in any other type (a `varchar` token, a `value` column that stores ciphertext) must be listed in `maskedFields`. A pivot declares its own block: the parent's declaration does not reach it.

### Generation errors

Each message names the YAML path and the module, and nothing is written.

| Declaration | Why it fails | Remedy |
| --- | --- | --- |
| `hasAuditing` (any value, module or pivot) | The key was removed. | Use `auditing: { isActive: true }`, or drop the key for `false`. |
| An `auditing` key other than `isActive`, `excludedFields`, `maskedFields` | Unknown key. | Remove it. |
| `isActive` missing or not a boolean | It is required inside the block. | Declare a literal `true` or `false`. |
| A list that is not a list of names | Wrong type. | Write a YAML list. |
| An entry that is not a property of the same definition | A typo would silently hide nothing. | Fix the name. |
| An entry that is a `relationship` property | A relationship has no column. | List the foreign-key property instead. |
| The same name in both lists | A winner cannot be guessed. | Keep one. |

### Grammar version

The `auditing` block belongs to the module grammar `aurora-3.0.json`, a new major version because removing `hasAuditing` is breaking. Earlier versions stay published unchanged. The SchemaStore pull request that publishes `aurora-3.0.json` is pending: until it is merged, editors that read SchemaStore validate against the previous version, and generation is not affected. `catalyst sheets push` and `pull` map `auditing.isActive` to the sheet's auditing column and keep the two lists already in the YAML.

## Property flags

Declared on an entry of `aggregateProperties`. All of them must be literal booleans: `yes`, `"true"` and any other value make generation fail naming the aggregate, the property and the value found.

| Key | Meaning |
| --- | --- |
| `readOnly` | No client ever writes the property. Absent from every create and update input and from the form. Rejected with `400` if a payload carries it. |
| `createOnly` | The client writes it only at creation. Absent from update inputs, disabled in the `edit` form, rejected with `400` on update. |
| `readonly` | Deprecated alias of `readOnly`. Normalized to `readOnly` with one warning per property. |
| `hasAssistant` | `false` excludes the property from the fields the assistant may fill, on a module with `hasAssistant: true`. See [Enable the assistant on a module](../../guides/frontend/enable-the-assistant-on-a-module/). |

An auto-increment property is treated as `readOnly` in the generated field schema without declaring it.

The reasoning, the runtime behavior and what each flag does on each surface are in [Property writability](../../concepts/backend/property-writability/).

### Generation errors for flag combinations

Each message names the file and the property, and nothing is written.

| Declaration | Why it fails | Remedy |
| --- | --- | --- |
| `readOnly` and `createOnly` on one property | A winner cannot be guessed without changing the contract. | Keep one. |
| `readOnly` and `readonly` on one property | Same. | Keep `readOnly`. |
| `createOnly` on a `type: relationship` property | A many-to-many or navigation property has no scalar entry for the flag to attach to. | Drop the flag. A many-to-one foreign key (`type: id` with a `relationship` block) is allowed. |
| `createOnly` on the primary key | The update-by-id handler still reads the key from the payload. | Drop the flag. |
| `createOnly` on an `autoIncrement` property | The property is already `readOnly`, so the flag would do nothing. | Drop the flag. |
| `createOnly` while `upsert` is not excluded in every layer | The generated `upsert` takes the update input, which no longer carries the field. | Add `upsert` to `excludedOperations`, or drop the flag. |
| `createOnly` and `isI18n` | The key stays in the update contract while the field schema rejects it, so every edit would fail. | Drop one. |
| `readOnly` and `isI18n` with `i18nStrategy: embedded` | Same failure shape. It is accepted with `i18nStrategy: table`. | Drop one, or use `table`. |

## Relationship keys

Declared in the `relationship` block of a property.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `avoidConstraint` | boolean | | `true` emits no database foreign key. `false` emits a real foreign key. |
| `onDelete` | action | none | Referential action when the target row is deleted. |
| `onUpdate` | action | none | Referential action when the target key is updated. |
| `traversableInTenantScope` | boolean | `false` | On a `hasTenant` module, lets a tenant-scoped read cross this relation, one hop. See [Scope a module by tenant](../../guides/backend/scope-a-module-by-tenant/). |

`onDelete` and `onUpdate` take one of the YAML spellings below. They have effect only with `avoidConstraint: false`. An action you do not declare leaves a plain foreign key, and the generator never infers one, including for many-to-many pivots. An unknown value stops generation and lists the valid ones.

| YAML | Drizzle |
| --- | --- |
| `cascade` | `cascade` |
| `restrict` | `restrict` |
| `no-action` | `no action` |
| `set-null` | `set null` |
| `set-default` | `set default` |

Adding or changing an action changes the constraint, so it needs a migration. See [Manage schema migrations](../../guides/backend/manage-schema-migrations/#referential-actions-on-a-relationship).

```yaml
relationship:
  type: many-to-one
  aggregateName: ToolsMailbox
  modulePath: tools/mailbox
  key: id
  field: mailbox
  avoidConstraint: false
  onDelete: restrict
```

`modulePath` names a `blueprint/<bounded-context>/<module>.module.yaml` that must exist in the project. A package bounded context qualifies once the package is installed with CLI 5.2.0 or later, because the render writes its YAMLs to `blueprint/`. A target that neither the project nor an installed package provides stops generation with `relationship.modulePath "<path>" does not name an existing schema`.

## Widget keys

Declared in the `widget` block of a property.

| Key | Type | Meaning |
| --- | --- | --- |
| `hint` | `{ text, example? }` | Adds an info tooltip beside the label of a form field. Both values seed the i18n keys `<Field>Hint` and `<Field>Example` once, and the JSON owns them afterwards. A property without `hint` generates the same output as before. |
| `type: dialog-string-list` | | A free-text `string[]` edited in a dialog, opened from a one-line summary. |
| `type: inline-string-list` | | The same list edited in a collapsible panel inside the form. |

Both string-list types are valid only on `type: array` with `arrayOptions.type: varchar`. Any other declaration stops generation and names the property. The procedure for `hint` and the choice between the two list widgets is in [Configure a frontend module](../../guides/frontend/configure-a-frontend-module/).

## Front keys

Declared in the `front` block of the module. This section covers `front.displayField`; the other `front` keys are in [Configure a frontend module](../../guides/frontend/configure-a-frontend-module/).

`front.displayField` is declared on the TARGET module and sets the label that the selector widgets (`select`, `multiple-select` and the `search-select` family) show for one of its rows, in the option list and in the trigger. `grid-select-element` reads it too, for its trigger label only: its dialog columns come from the target's standalone columns. It takes two shapes:

| Shape | Example | Meaning |
| --- | --- | --- |
| Field name | `name` | The label is that field. Unset means `name`. |
| Template | `'{code} - {name}'` | Each `{field}` expands to the field value. Text outside the braces is kept as is. A null field expands to an empty string. |

### Relation path placeholder

A template may read a field of a to-one relation of the target with `{<relation>.<field>}`:

```yaml
# blueprint/business-partner-portal/business-partner.module.yaml
front:
  displayField: '{tenant.name} ({tin})'
```

The path is the declaration. Every selector of that target loads the relation and nothing else needs configuring: option lists, async search and load-more pages, and the relation filter of the list. A selector that labels its selected value from the record (`async-search-select`, `grid-select-element`, and the many-to-many `multiple-search-select` and `async-multiple-search-select`) reloads that value from the target by id when the record opens, with the same relations. That is one extra request per such selector. The reload changes labels, never the linked ids. A null relation renders an empty segment.

`catalyst generate` validates the template when it loads the schema, before it writes any file:

| Rule | If broken |
| --- | --- |
| Exactly two segments, `<relation>.<field>`. | A longer path stays literal text. |
| `<relation>` is a to-one relation of the target: a `many-to-one`, or a `one-to-one`. | A to-many relation, or an unknown name, stops generation. |
| The template has at least one flat placeholder. | Generation stops. |
| On a `hasTenant: true` target, the relation declares `traversableInTenantScope: true`. | Generation stops. The generator never adds the flag. |

Consumers that need a single field (the foreign-key column of a list, the delete toast, the free-text search column) use the first flat placeholder (`tin` above) and do not load the relation. A template without relation paths generates exactly what it did before.

Not supported: searching options by the related field, paths of two or more hops, to-many relations in a label, and the target's own list columns showing the dotted label.

## List filters

There is no `filterable` or `filter` key. The filter of each list column is derived from the property type: a `date` gets a range, an `enum` a multi-select, a many-to-one a search over the related records, and `json` or `blob` none. The mapping is in [Typed table filters reference](../frontend/typed-table-filters/#from-yaml-type-to-filter-type).

## Related

- [Property writability](../../concepts/backend/property-writability/) — what `readOnly` and `createOnly` do.
- [Tenant scope](../../concepts/backend/tenant-scope/) — what `hasTenant` and `traversableInTenantScope` do.
- [Typed table filters reference](../frontend/typed-table-filters/) — which property type gets which list filter.
- [Custom fields reference](../custom-fields/) — `hasCustomFields` and its generated surface.
- [Data-change auditing](../../concepts/backend/data-change-auditing/) — what an audited write records and what it hides.
