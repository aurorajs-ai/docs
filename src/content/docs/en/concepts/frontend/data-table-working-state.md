---
title: "Data table identity and working state"
sidebar:
  order: 2
description: "Why every persisting table has a stable tableId, why a list keeps its search, sort, page and filters in the URL, and how a strict parser keeps that URL safe."
---

## Why this exists

A list is more than its rows. The user has typed a search, picked a sort, moved to page 3 and added two filters. If that state lives only in component signals, leaving the route or reloading the page throws it away. If the column layout is stored under a key that includes the router URL, the key changes with the query string and with `/:id`, and two tables on one route collide.

Two ideas fix both problems:

- A table that persists anything has a **stable identity**, the `tableId`. It names the table, never the place it is rendered.
- The **working state** of a list (search, sort, page, page size, filters) is serializable, lives in the URL, and is validated before the table uses it.

## How it works

### Identity

The `tableId` has the shape `<bc>.<module>.<variant>[.<dataKey>]`, camelCase like the permission names (`iam.tag.list`). The variant tells apart the tables of one module (`list`, `embed`, `viewer`). The optional data key comes from data, never from the URL, and exists for a table whose columns depend on a record: the report viewer is `reporting.report.viewer.<reportId>`, so two reports keep separate column layouts.

The column layout (pinning, visibility, order) is stored per `tableId`. The router URL is not part of the key. Where it is stored is a port, `DataTableLayoutStore`, and its only adapter keeps it in `sessionStorage`: the layout lasts for the browser tab session and never reaches the server. Only the active view of a list crosses sessions (see [Saved views manager](../table-views-manager/)).

### Working state in the URL

Only the list that **owns its route** binds its state to the URL. Its resolver parses the query string once, fetches the first page with that state, and the component starts with its signals already hydrated, so there is no page-0 flash followed by a second fetch. From then on the component rewrites the query string whenever the state changes. Writes replace the history entry, so Back leaves the list instead of stepping through every sort click.

When the user enters the list with no working-state parameters (from the sidebar, for example), a per-table copy in `sessionStorage` restores the last state of this browser tab session. That copy is stored in its URL form and goes through the same parser as the URL.

A new session has no copy, so a forgotten search never comes back days later. An application with the `tools` package then starts the list from the account's active view: its filter and sort, and its columns. Without an active view it starts from the defaults and the declared columns. Any working-state parameter in the URL, such as a shared link, wins over both.

### The parser is an allow-list

The URL is user input, so a pure parser validates it against the table's own metadata before anything reaches the data layer: only known node shapes, only filterable columns, only operators allowed for that column, bounded length, depth and node count. The `filter` parameter is all or nothing. If any part is invalid, the whole filter is discarded, because dropping one branch of an `or` would silently change the result. Invalid scalars (`sort`, `page`, `size`) fall back to their defaults. In both cases the user sees a notice and the URL is rewritten to its clean form.

This parser is a UX layer, not a security boundary: anyone can send arbitrary GraphQL. Its job is to never send the backend a query the table's UI could not have produced, and never break the screen.

## When it applies

- You add `au-column-toggle` to any table: it requires a `tableId`.
- You open a list with `?search=…&sort=-issuedAt&page=2` in the URL, or share that link.
- A list shows a notice saying a filter or some parameters were discarded.
- You write a list by hand and want it to behave like the generated ones.

## Trade-offs and limits

- **Column layouts reset.** Layouts saved under the previous router-URL keys, or in `localStorage`, are not read; each user starts from the active view or the declared columns.
- **State is per tab.** Opening a list in a new tab starts from the active view, not from the search of another tab.
- **Back does not undo a sort or filter.** History entries are replaced, not pushed.
- **Filters accept AND/OR groups up to depth 2.** The default grammar admits `and`/`or` groups and one level of subgroups. A table can narrow it with `groupOperators` and `maxDepth`. What a leaf may contain depends on its column's filter type: see [Typed table filters](../typed-table-filters/).
- **Secondary tables stay in memory.** Embedded lists, many-to-many managers and dialogs have a `tableId` for their column layout but never read or write the URL.
- **Relation filters wait for a lookup.** A list whose URL filter picks related records looks their ids up before its first fetch, and discards the whole filter if one id no longer exists.
- **Custom-field columns arrive late.** A list whose URL filter or search touches custom-field columns waits for the field catalog before its first fetch and shows its loading state meanwhile, instead of a wrong page.
- **`view` names the active view.** It is owned only when the application has a views store; without one it is accepted and ignored. On its own it never applies a state: the filter and sort come from their own params.

## Related

- [How-to: Wire a hand-written list to the URL working state](../../../guides/frontend/wire-a-list-to-the-url-working-state/) — the practical steps.
- [Reference: Data table working state](../../../reference/frontend/data-table-working-state/) — parameters, limits, storage keys and API.
- [Concept: Typed table filters](../typed-table-filters/) — what a filter leaf holds and how relation filters are restored.
- [Embed mode](../embed-mode/) — why an embedded list keeps its state in memory.
- [Concept: Saved views manager](../table-views-manager/) — the selector beside the search, and how a view is applied.
- [Column pinning (TanStack)](../tanstack-column-pinning/) — what the stored column layout contains.
