---
title: Wire a hand-written list to the URL working state
description: "Give a hand-written data table a stable tableId and keep its search, sort, page and filters in the URL, the way generated lists do."
---

## Goal

Make a hand-written, route-owning list keep its working state in the URL and restore it on reload, and give any table with a column toggle a stable `tableId`.

## Before you start

- Generated lists already do all of this: regenerate the module from its YAML instead of editing by hand. This guide is for lists you write yourself (for example a tools screen).
- The list is server-paginated with `usePaginatedDataTable` and owns its route.
- Its columns declare `filterable` and `sortable` explicitly.

## Steps

1. **Pick the `tableId`.** Use `<bc>.<module>.<variant>`, camelCase, for example `tools.procedure.list`. Add a fourth data segment only if the columns depend on a record, as in `reporting.report.viewer.<reportId>`.
2. **Pass it to the column toggle.** `au-column-toggle` requires it:

   ```html
   <au-column-toggle [table]="paginated.table" [columns]="columns" [tableId]="tableId" />
   ```

3. **Parse the entry in the route resolver.**

   ```ts
   const workingState = resolveListWorkingState(route, {
     tableId: 'tools.procedure.list',
     metadata: buildWorkingStateMetadata(columns, { defaultPageSize: DEFAULT_PAGE_SIZE }),
   });
   // fetch the first page from workingState.state, unless workingState.skipFetch
   // return { pagination, workingState }
   ```

4. **Start the table already hydrated.** Pass the parsed state to the preset:

   ```ts
   protected readonly paginated = usePaginatedDataTable<Procedure>({
     // ...
     initialState: this.dataResolved?.workingState.state,
   });
   ```

5. **Bind the URL.** Only for the route-owning list:

   ```ts
   protected readonly urlState = useUrlWorkingState({
     tableId: this.tableId,
     paginated: this.paginated,
     metadata: buildWorkingStateMetadata(columns, { defaultPageSize: DEFAULT_PAGE_SIZE }),
     resolved: this.dataResolved?.workingState,
     enabled: () => true,
   });
   ```

6. **Handle custom-field columns, if the module has them.** Pass `deferredColumnPrefixes` and `deferSearch: true` to `buildWorkingStateMetadata` in the resolver and the component, give `useUrlWorkingState` a `deferredMetadata` that returns the metadata with the late columns (or `undefined` while they load), and show the loading state while `urlState.pending()` is true.

7. **Show the saved-views manager, if the application has `tools`.** Give the toggle a template reference and mount the manager beside the search, only in standalone mode:

   ```html
   <au-column-toggle #columnToggle [table]="paginated.table" [columns]="columns" [tableId]="tableId" />
   <au-data-table-views
     [tableId]="tableId"
     [workingState]="urlState"
     [columnToggle]="columnToggle"
     [columns]="filterableColumns()"
   />
   ```

   Bind the table's loading state to `paginated.loading() || urlState.pending()`: a new session waits for the active view before its first fetch. Without a views store the manager renders nothing.

For a table that is not the route owner (an embedded list, a manager, a dialog), only steps 1 and 2 apply; if it calls `useUrlWorkingState`, set `enabled: () => false`.

## Verify it worked

1. Open the list, then search, sort and filter. The query string shows `search`, `sort`, `page`, `size` and `filter`.
2. Reload the page: the same state and rows come back, with a single first fetch.
3. Leave the list and re-enter it from the sidebar: the last state is restored.
4. Open the list with `?filter=!!!`: the filter is discarded, a notice appears and the URL is rewritten without it.
5. In the browser's session storage, the column layout is under `au-data-table-state:<tableId>`; nothing is written to local storage.
6. With `tools` installed, choose a saved view: the URL gains `view=<id>` beside its filter and sort, and the search and page stay.

## Troubleshooting

- **A filter in the URL is always discarded.** Its column is not `filterable`, its operator or value does not fit the column's filter type, or it exceeds the grammar that `groupOperators` and `maxDepth` in the metadata allow (default: `and`/`or`, depth 2). See [Add typed filters to a list](../add-typed-filters-to-a-list/).
- **The table shows no rows or the wrong page after a deep link in a module with custom fields.** Set `deferredColumnPrefixes` and `deferSearch` in both resolver and component; otherwise the first fetch runs before the custom-field columns exist.
- **Two tables on one route share a column layout.** Their `tableId` values are equal. Give each its own variant.

## Related

- [Concept: Data table identity and working state](../../../concepts/frontend/data-table-working-state/)
- [Concept: Saved views manager](../../../concepts/frontend/table-views-manager/)
- [Reference: Data table working state](../../../reference/frontend/data-table-working-state/)
- [Add typed filters to a list](../add-typed-filters-to-a-list/)
- [Configure a frontend module](../configure-a-frontend-module/)
