---
title: "Typed table filters reference"
description: "The filter type of each YAML property type, the operators and controls per type, how each leaf compiles to a query, the value rules, and the public types and helpers."
---

This page is the consult-fast reference. For the *why*, read [Typed table filters](../../../concepts/frontend/typed-table-filters/). For the steps, read [Add typed filters to a list](../../../guides/frontend/add-typed-filters-to-a-list/). The URL format is in [Data table working state reference](../data-table-working-state/).

## From YAML type to filter type

The YAML declares nothing for filters: the property type decides.

| YAML property | Filter type |
| --- | --- |
| `varchar`, `char`, `text` | `text` |
| embedded-i18n `varchar` (the `<field>I18nSearchText` column) | `text` |
| `int`, `smallint`, `bigint`, `decimal`, `float` | `number` |
| `date` | `date` |
| `dateTime` | `dateTime` |
| `boolean` | `boolean` |
| `enum` | `enum` |
| `array` with `arrayOptions.type: enum` | `enumArray` |
| `array` with `arrayOptions.type: varchar` | `textArray` |
| many-to-one, and one-to-one that owns the foreign key (`field` set) | `relation`, always filterable whatever the target's display field |
| has-one navigation and many-to-many | `text`, only if the target's display field is text; otherwise not filterable |
| `json`, `jsonb`, `blob`, `timestamp` | not filterable |
| `array` of anything but `enum` or `varchar` (for example `id`) | not filterable |
| `password`, `secret`, `encrypted`, `id` (not a foreign key) | no column |

For a `relation` column, `searchable` still depends on the target's display field being text.

## Operators, controls and compilation

| Filter type | Extra fields | Operators | Control | Compiles to `where` |
| --- | --- | --- | --- | --- |
| `text` | none | `contains`, `equals`, `startsWith`, `endsWith` | text input | `{ iLike }` with wildcards, or `{ eq }` |
| `number` | none | `equals`, `between` | number input, or from / to pair | `{ eq }` (a `Number`), or `{ gte, lte }` |
| `date` | none | `between` | two date pickers | `{ gte, lte }` |
| `dateTime` | none | `between` | two date-time pickers | `{ gte, lte }` on the exact instants |
| `boolean` | none | `equals` | select: empty, Yes, No | `{ eq: true }` or `{ eq: false }` |
| `enum` | `options`, `i18nPrefix` | `in`, `notIn` | multi-select | `{ in }`, `{ notIn }` |
| `enumArray` | `options`, `i18nPrefix` | `overlap` | multi-select | `{ overlap }` |
| `textArray` | none | `contains` | text input | `{ contains: [value] }` |
| `relation` | `field` (the foreign-key property) | `in`, `notIn` | asynchronous multi-select | `{ <field>: { in } }`, `{ <field>: { notIn } }` |

- `between` is inclusive. An empty bound is open; both empty is invalid.
- A `relation` condition filters by the foreign key, never nested under the relation name. The column keeps its dot-path id for sort and search.
- `greaterThan` and `lessThan` exist in the vocabulary but belong to no filter type. Custom-field columns keep six free-text operators (`contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan`) and their own compilation.

## The leaf and the tree

```ts
interface FilterLeaf { c: string; o: string; v: string | string[] }  // column id, operator, value
type FilterGroup = { and: FilterNode[] } | { or: FilterNode[] };
type FilterNode = FilterGroup | FilterLeaf;
type FilterTree = FilterGroup;                                       // the root is always a group
```

| `v` | For operators |
| --- | --- |
| one non-empty string | `contains`, `equals`, `startsWith`, `endsWith`, `greaterThan`, `lessThan` |
| non-empty list of non-empty strings | `in`, `notIn`, `overlap` |
| exactly two strings, at least one non-empty | `between` (`[from, to]`) |

```json
{ "and": [
  { "c": "status", "o": "in", "v": ["draft", "posted"] },
  { "or": [
    { "c": "amount", "o": "equals", "v": "100" },
    { "c": "isPaid", "o": "equals", "v": "false" }
  ] }
] }
```

- One operator per group; groups are non-empty; subgroups only under the root (depth 2).
- When compiled, a group with one child is unwrapped and an empty group disappears.

## Value rules

Each non-empty value must pass the rule of its filter type, or the whole filter is discarded.

| Filter type | Rule |
| --- | --- |
| `number` | `-?\d+(\.\d+)?` |
| `date` | `YYYY-MM-DD` and a real calendar day |
| `dateTime` | ISO instant `YYYY-MM-DDTHH:mm:ss(.sss)Z` |
| `boolean` | `true` or `false` |
| `enum`, `enumArray` | one of the declared `options` |
| `relation` | a uuid; after the lookup, an id that exists |
| `text`, `textArray` | any string |

Rejected examples: `greaterThan` or `lessThan` on a text column, `contains` on a relation column, `contains` or `greaterThan` on a number or date column. `equals` on a number and the text operators on a text column stay valid.

## Relation restore

| Step | Behavior |
| --- | --- |
| Parse | A valid relation leaf makes the result `deferred` and lists the ids to look up per column; the resolver skips the first fetch |
| Lookup | `useUrlWorkingState` calls `findByIds` for each relation column |
| All ids exist | the filter is applied; the table fetches once |
| Any id missing | the whole filter is discarded with a notice; the table fetches once without it |

`urlState.pending()` is true meanwhile. A relation leaf whose column has no entry in `relationSources` throws.

## Filter panel behavior

| Element | Behavior |
| --- | --- |
| Filters button (first part) | opens the side panel with the builder |
| Count part (second part) | only while a filter is applied; shows the number of top-level nodes; opens the chips popover |
| Chips popover | one chip per top-level node and a Clear button; removing a chip removes the whole node |
| Apply | enabled only when the draft would be accepted by the URL parser; emits the draft, or `null` when empty |
| Clear (panel) | empties the draft and removes the applied filter at once; the panel stays open |
| Cancel | discards the draft and shows the applied filter |
| X, Esc, click outside | closes the panel and keeps the draft for the next opening |

## API

```ts
// Column declaration
type ColumnFilterSpec =
  | { type: 'text' | 'number' | 'date' | 'dateTime' | 'boolean' | 'textArray' }
  | { type: 'enum' | 'enumArray'; options: readonly string[]; i18nPrefix: string }
  | { type: 'relation'; field: string };
// filterable: true requires filter; filterable false or absent forbids it.

getFilterableColumns(columns)          // FilterableColumn[]: label, filter and allowed operators
filterOperatorsOf(column)              // the operators a column accepts

// Relation data source (injection context)
useRelationFilterSource<T>({ listConfig, searchColumns, displayFieldTemplate })
// returns RelationFilterSource: options, loading, labels, onSearch, onLoadMore, findByIds

// Compilation
buildFilterWhere(tree | null, columns, resolveFilter?)  // WhereClause | undefined

// Component inputs / output
// au-table-filters: [columns], [relationSources], [value] -> (filtersChange): FilterTree | null
// useUrlWorkingState({ ..., relationSources })
```

- `buildFilterWhere` throws on a leaf with an unknown column, an operator its type lacks or a value of the wrong shape: only the builder and the parser produce leaves, so that is a wiring bug.
- `ServerTableState.filter` and the filter atom hold a `FilterTree | null`. The earlier flat `ColumnFilter` list remains only as the input of a custom-field `resolveFilter`.
