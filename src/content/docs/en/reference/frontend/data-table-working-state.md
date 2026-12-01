---
title: "Data table working state reference"
description: "tableId format, URL parameters, the filter tree, parser limits, storage keys and the public API of a list's working state."
---

This page is the consult-fast reference. For the *why*, read [Data table identity and working state](../../../concepts/frontend/data-table-working-state/). For the steps, read [Wire a hand-written list to the URL working state](../../../guides/frontend/wire-a-list-to-the-url-working-state/).

## `tableId`

Format: `<bc>.<module>.<variant>[.<dataKey>]`, camelCase.

| Segment | Meaning | Example |
| --- | --- | --- |
| `<bc>` | bounded context | `iam`, `businessPartnerPortal` |
| `<module>` | module | `tag`, `businessPartner` |
| `<variant>` | tells apart the tables of one module | `list`, `embed`, `viewer` |
| `<dataKey>` | optional, taken from data, never from the URL | `reporting.report.viewer.<reportId>` |

- Generated lists emit `<bc>.<module>.list`; an embed-capable list uses `<bc>.<module>.embed` while it runs with `mode() === 'embed'`.
- The first two segments plus `get` name the module's read permission (`iam.tag` → `iam.tag.get`). This is a naming rule; no code reads the permission from the id.
- `au-column-toggle` takes `tableId` as a required input.

## URL parameters

| Param | Value |
| --- | --- |
| `search` | free text |
| `sort` | column id; `-col` means descending |
| `page` | zero-based non-negative integer |
| `size` | one of the table's page-size options (`DEFAULT_PAGE_SIZE_OPTIONS`) |
| `filter` | base64url of a compact JSON tree |
| `view` | reserved: read and preserved, never applied |

Only the route-owning list binds the URL. Embedded lists, many-to-many managers and dialogs keep their state in memory. Defaults are omitted from the URL; unrelated query params are preserved.

## The `filter` tree

A tree of groups and leaves. The root is always a group.

```json
{ "and": [ { "c": "name", "o": "contains", "v": "acme" } ] }
```

- Group: `{ "and": [...] }` or `{ "or": [...] }`, non-empty.
- Leaf: `{ "c": <columnId>, "o": <operator>, "v": <string | string[]> }`, with no extra keys. `v` is a list for `in`, `notIn`, `overlap` and the `[from, to]` pair of `between`.
- Operators (`FILTER_OPERATORS`): `contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan`, `between`, `in`, `notIn`, `overlap`.
- A leaf column must be `filterable`, its operator allowed for the column's filter type, and each non-empty value must pass the value rule of that type. Operators and rules per type are in [Typed table filters reference](../typed-table-filters/).

### Limits

| Limit | Value |
| --- | --- |
| Encoded length | 2000 characters (`MAX_FILTER_PARAM_LENGTH`) |
| Nodes | 32 (`MAX_FILTER_NODES`) |
| Characters per value | 256, non-empty (`MAX_FILTER_VALUE_LENGTH`); an empty `between` bound is open |
| Depth | 2 (`MAX_FILTER_DEPTH`) |
| Per-table grammar | `groupOperators` (default `['and', 'or']`) and `maxDepth` (default `2`) in `buildWorkingStateMetadata` |

## Invalid input

| Case | Result |
| --- | --- |
| Any part of `filter` invalid | the whole filter is discarded, a notice is shown, the URL is rewritten |
| A relation condition holds an id that no longer exists | the whole filter is discarded, a notice is shown, the table fetches once without it |
| Invalid `sort`, `page` or `size` | that parameter falls back to its default, a notice is shown |

Notices are shown by the component after the route activates, never by the resolver.

## Storage keys (`localStorage`)

| Key | Holds |
| --- | --- |
| `au-data-table-working-state:<tableId>` | the URL form of the state; restored when the list is entered with no working-state params, through the same parser |
| `au-data-table-state:<tableId>` | column layout: `columnPinning`, `columnVisibility`, `columnOrder` |

Column layouts stored under the earlier router-URL keys are not read.

### `DataTableLayoutStore` port

`au-column-toggle` persists the layout through this abstract port, not straight to `localStorage`. The scaffold binds `LocalStorageDataTableLayoutStore` (the key above); the `tools` package binds an adapter that saves the default view on the server ([Saved table views](../../../concepts/backend/table-views/)).

| Method | Contract |
| --- | --- |
| `load(tableId)` | `Observable<ColumnLayout \| null>`; may emit late, and the toggle applies the layout when it arrives |
| `save(tableId, layout)` | stores the layout; a store that cannot write drops the write |
| `clear(tableId)` | removes the stored layout (used by `reset()`) |

No method throws: a store that cannot read answers `null`. The filter, sort and page do not belong to the port: they live in the URL.

## API

```ts
// Route resolver: parses the entry once.
resolveListWorkingState(route, { tableId, metadata })
// returns { state, issues, filter, skipFetch, ... }

buildWorkingStateMetadata(columns, {
  defaultPageSize,
  deferredColumnPrefixes?, // custom-field columns that load late
  deferSearch?,            // search also covers late columns
  groupOperators?, maxDepth?, operators?,
})

// Component: binds the hydrated atoms to the URL.
useUrlWorkingState({ tableId, paginated, metadata, resolved, enabled, deferredMetadata?, relationSources? })
// returns { pending: Signal<boolean> }

usePaginatedDataTable({ ..., initialState })
// also exposes workingState and hydrate(state)
```

- `useUrlWorkingState` rewrites the URL to its canonical form (replacing the history entry), shows the notices, follows external query changes and keeps the stored copy in sync.
- `enabled: () => false` keeps a table out of the URL (embedded lists, managers, dialogs).
- `relationSources` maps a relation column id to its data source; a saved relation filter is looked up by ids through it before the first fetch. See [Typed table filters reference](../typed-table-filters/#relation-restore).
- When `deferredColumnPrefixes` or `deferSearch` applies, the resolver sets `skipFetch`, the component fetches once `deferredMetadata()` returns metadata, and `pending()` is true meanwhile.

See also the [Composables reference](../composables/).
