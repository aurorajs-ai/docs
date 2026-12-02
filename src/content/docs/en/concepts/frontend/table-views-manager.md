---
title: "Saved views manager"
sidebar:
  order: 3
description: "Why every generated list has a views selector beside its search, how a view is applied and kept active, and why the working state and the column layout last only for the browser tab session."
---

## Why this exists

A user composes a filter, a sort and a column layout, and wants to come back to it, or hand it to the team. Saved views on the server ([Saved table views](../../backend/table-views/)) store that, but a user needs a screen to use them.

There was a second problem. The copy of the working state in `localStorage` brought back a forgotten search days later, and the resulting empty list read as missing data. The manager solves both: a saved view is the stable thing, and everything transient lasts only for the session.

## How it works

### The selector

Beside the search box of every route-owning list there is a selector with two groups: «Mis vistas» (your own, with «Vista predeterminada» first) and «Del equipo» (shared). The active view is marked, and it shows a modified mark when the current filter, sort or columns differ from it. Embedded lists, many-to-many managers and dialogs do not get it, and neither does an application without the `tools` package.

«Vista predeterminada» is virtual: the list's declared columns, no filter and the default sort. It is never stored, renamed, shared or deleted.

### Saving, editing and deleting

«Guardar vista actual…» opens a dialog that asks the name and summarizes what will be saved: the filter, the sort and the number of visible columns. A view never stores the search, the page or the page size. The new view becomes the active one.

«Compartir con el equipo» appears only to an account with `tools.tableView.share` and at least one direct tenant. A tenant selector appears only when it has more than one. Edit and delete appear only for the owner, or for `iam.sudo` on a shared view of someone else. The server enforces the same rules; the interface only hides what would be refused. Deleting a shared view warns that other users will stop seeing it.

### Applying a view

Choosing a view applies its filter and sort to the working state through the same strict parser a URL uses, and its columns to the column toggle. The current search, page and size stay. An invalid filter is discarded whole, with a notice that talks about the view, not about "the link". Column ids the list no longer has are dropped, with another notice.

The active view travels in the `view` URL param, and the account's active view of each list is also recorded on the server, so it follows the account across sessions and devices.

### What lasts how long

| State | Lasts |
| --- | --- |
| Active view | across sessions and devices (server) |
| Search, page, manual filter and sort | the browser tab session (`sessionStorage`) |
| Column visibility, order and pinning changed by hand | the browser tab session (`sessionStorage`) |
| Anything in the URL | the URL: a shared link wins over everything stored |

A new session has no copy, so the list starts from the active view as it is: its filter, sort and columns. With «Vista predeterminada» or no active view, it starts from the declared columns. The first fetch waits for the active view, so the list shows its loading state and then fetches once.

### When a view is no longer available

If the account's active view is deleted or unshared, the next entry clears the filter and sort, makes «Vista predeterminada» active and shows a notice. Columns are kept: the session's column layout belongs to the user until the user picks a view. A link that carries a `view` the recipient cannot see keeps its filter and sort, drops the `view` param and shows no notice, so nothing about that view is revealed.

## When it applies

- You open any generated list in an application with `tools`.
- You see a list start filtered, because your active view has a filter.
- A colleague's shared view disappears from your selector.
- You write a list by hand and want the manager (see the [how-to](../../../guides/frontend/wire-a-list-to-the-url-working-state/)).

## Trade-offs and limits

- **Column changes do not persist.** A new session forgets hidden or moved columns, unless they were saved in a view. This is deliberate: only the active view travels.
- **The state is per tab.** A new tab starts from the active view.
- **Old copies are abandoned.** The `localStorage` copies of the working state and the column layout are never read or migrated.
- **No cleanup of old default rows.** Rows from the previous server column layout keep an unused `state.columns`.
- **Views validate late.** The server does not know a list's columns, so a saved filter is checked by the client parser each time it is applied.

## Related

- [Concept: Saved table views](../../backend/table-views/) — the server side: rows, visibility and permissions.
- [Concept: Data table identity and working state](../data-table-working-state/) — the `tableId`, the URL form and the parser.
- [How-to: Wire a hand-written list to the URL working state](../../../guides/frontend/wire-a-list-to-the-url-working-state/)
- [Reference: Data table working state](../../../reference/frontend/data-table-working-state/) — the `DataTableViewsStore` port and the component inputs.
