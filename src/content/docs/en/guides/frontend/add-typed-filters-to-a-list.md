---
title: Add typed filters to a list
description: "Give a list column its typed filter: how a generated column gets it from the YAML type, and how to declare it, wire the relation sources and compile the filter in a hand-written list."
---

## Goal

Have every filterable column of a list filter by its data type (ranges, selectors, search over related records), with AND/OR groups, and have a hand-written list behave the same way as a generated one.

## Before you start

- Generated lists need no code: the filter type comes from the property type in the module YAML. Skip to steps 1 and 2.
- For a hand-written list, you need the working state wired as in [Wire a hand-written list to the URL working state](../wire-a-list-to-the-url-working-state/).

## Steps

### Generated lists

1. **Check the type of the property in the YAML.** There is no `filterable` or `filter` key to set: the property type decides. The table is in the [reference](../../../reference/frontend/typed-table-filters/#from-yaml-type-to-filter-type). A `date` property gets a date range, an `enum` a multi-select, a many-to-one a search over the related records, and `json` or `blob` no filter.
2. **Regenerate the module.**

   ```bash
   catalyst generate front module --name=<bounded-context>/<module> --force
   ```

   The columns file now declares `filterable: true` and `filter: { type: ... }` on each filterable column, and the list component declares one `useRelationFilterSource` per many-to-one column.

### Hand-written lists

3. **Declare `filter` on every filterable column.** `filterable: true` without `filter` fails the type checker.

   ```ts
   { id: 'invoiceDate', filterable: true, filter: { type: 'date' } },
   { id: 'status', filterable: true,
     filter: { type: 'enum', options: ['draft', 'posted'], i18nPrefix: 'bpp.purchaseInvoiceHeader.Status' } },
   { id: 'legalEntity.name', relation: { association: 'legalEntity' }, filterable: true,
     filter: { type: 'relation', field: 'legalEntityId' } },
   ```

   `i18nPrefix` is the prefix of the enum cell (`<bc>.<module>.<PropPascal>`), so chips and options show the same labels as the table.

4. **Create a data source for each relation column.** Call it from the component's injection context, with the target module's list configuration, its searchable columns and its display-field template:

   ```ts
   protected readonly legalEntityFilterSource =
     useRelationFilterSource<BusinessPartnerPortalLegalEntity>({
       listConfig: LEGAL_ENTITY_LIST_CONFIG,
       searchColumns: getSearchableColumnIds(getLegalEntityStandaloneColumns({ translator: this.transloco })),
       displayFieldTemplate: '{name}',
     });

   protected readonly relationFilterSources = { 'legalEntity.name': this.legalEntityFilterSource };
   ```

   The key is the column id. Skip this step if no column has `type: 'relation'`.

5. **Bind the filter component.** Expose the filterable columns as a function, so labels follow the language, and pass the sources:

   ```ts
   protected readonly filterableColumns = () => getFilterableColumns(this.baseColumns);
   ```

   ```html
   <au-table-filters
     [columns]="filterableColumns()"
     [relationSources]="relationFilterSources"
     [value]="paginated.filters.value()"
     (filtersChange)="paginated.setFilters($event)"
   />
   ```

6. **Pass the sources to the URL binding**, so a saved relation filter is looked up before the first fetch:

   ```ts
   protected readonly urlState = useUrlWorkingState({
     // ...
     relationSources: this.relationFilterSources,
   });
   ```

   Show the table's loading state while `urlState.pending()` is true.

7. **Compile the tree in the route resolver.** The filter is a tree, so pass it whole:

   ```ts
   const filterWhere = buildFilterWhere(state.filter, columns);
   ```

   `usePaginatedDataTable` already does the same for later fetches.

## Verify it worked

1. Open the list and click **Filters**. Each column offers the controls and operators of its type: a range for dates and numbers, a multi-select for enums, a search for relation columns.
2. Add a condition and an OR subgroup and apply. The toolbar button gains a second part with the number of top-level conditions; its popover shows one chip per node.
3. Reload the page. The same filter, the same chips with names, and the same rows come back after a single fetch.
4. Delete one related record that the filter uses (or edit its id in the URL) and reload. The filter is discarded with a notice and the table fetches once, unfiltered.

## Troubleshooting

- **The type checker rejects a column.** `filterable: true` needs `filter`, and `filter` is not allowed when the column is not filterable.
- **A relation filter throws "has no entry in relationSources".** The column id in the map does not match the column. Use the exact column id, dot path included.
- **A filter in the URL is always discarded.** Its operator does not belong to the column's type (for example `contains` on a number, or `greaterThan` on text), a value has the wrong shape, or it nests deeper than two levels. See the [value rules](../../../reference/frontend/typed-table-filters/#value-rules).
- **A column you expected to filter is missing from the panel.** Its property type has no filter (`json`, `blob`, an array of ids), or a hand-written column does not declare `filterable`.
- **The list never leaves its loading state after opening a link with a relation filter.** The by-ids lookup failed and the error is not swallowed; check the target module's list query and permissions.

## Related

- [Concept: Typed table filters](../../../concepts/frontend/typed-table-filters/)
- [Reference: Typed table filters](../../../reference/frontend/typed-table-filters/)
- [Wire a hand-written list to the URL working state](../wire-a-list-to-the-url-working-state/)
