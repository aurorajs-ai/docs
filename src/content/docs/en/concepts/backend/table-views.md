---
title: Saved table views
description: How the tools bounded context stores the views of a list on the server — personal, shared by tenant and the automatic default — who sees them, who edits them, and how the column layout follows the account.
---

## Why this exists

A list's configuration is more than its rows: the filters a user composed, the sort, the columns they hid or pinned. Kept only in the browser, that configuration is lost on another device and cannot be handed to a colleague. The account's `meta` cannot hold it either, because only the owner reads it and an item is never replaced, so a view shared with a team would have nowhere to live.

The table-view capability of the `tools` bounded context is the server side of that need. One row is one named view of one list, identified by its [`tableId`](../../frontend/data-table-working-state/).

## How it works

### What a view holds

A `ToolsTableView` row has a `tableId`, a `name`, an owner account, an `isShared` flag, a tenant (only when shared), an `isDefault` flag and a `state`. The state has exactly three optional keys, in the same form the URL uses:

| Key | Holds |
| --- | --- |
| `filter` | the `filter` URL parameter, the base64url filter tree |
| `sort` | the `sort` URL parameter, `col` or `-col` |
| `columns` | the column layout: `columnPinning`, `columnVisibility`, `columnOrder` |

Search, page and size never belong to a view. Any other key is rejected with a `400`, and so is a state over 16 KB. The server does not check column names, because it does not know a list's columns: a client must pass a saved `filter` and `sort` through the working-state parser before using them.

### Who sees a view

An account sees two kinds of rows for a `tableId`:

- its own **personal** views;
- the **shared** views whose tenant is one of its direct tenants or an ancestor of one of them.

An account with no tenants sees no shared view, never all of them. The ancestors come from `dAncestorTenants`, a read-only list on the account (see [Tenant scope](../tenant-scope/)). The module declares `hasTenant: false` on purpose: the generated tenant scope matches direct tenants and descendants, which is the opposite direction, so this visibility rule is written by hand.

### Permissions

Every operation requires the read permission of the list itself, derived from the `tableId`: `<bc>.<module>.<variant>` becomes `<bc>.<module>.get`. The client never sends it, and `iam.sudo` does not bypass it. A list whose read permission does not follow that name cannot save views.

Sharing needs the global permission `tools.tableView.share`, seeded with no role like every permission, so you assign it by hand. A shared view belongs to one direct tenant of its owner. The owner picks it when there are several, and the server never chooses.

### Who edits a view

Only the owner edits or deletes a view. An account with `iam.sudo` also edits and deletes the **shared** views of other accounts, limited to `name` and `state`, and never their personal views, which stay invisible to it. The owner of a row is always the account of the token: no payload carries an owner.

### The default view and the column layout

Each account has at most one automatic **default** personal view per `tableId`. It stores only columns, and it is the server home of the column layout. Its id is derived from the account and the `tableId`, and it is written with an upsert, so two concurrent saves converge on one row.

The column toggle does not write to `localStorage` directly. It goes through the `DataTableLayoutStore` port, which has three operations: `load`, `save` and `clear`. The scaffold binds an adapter that keeps the layout in `localStorage` (key `au-data-table-state:<tableId>`). When the `tools` package is installed, it binds an adapter that loads the default view, debounces saves by 500 ms and sends them to the server, so the layout follows the account across browsers. A failed save shows no blocking message and is retried on the next change.

### Operations

| GraphQL operation | Purpose |
| --- | --- |
| `toolsGetVisibleTableView(tableId)` | the views of one list the account may see, default first |
| `toolsCreateOwnTableView` | create a personal or shared view |
| `toolsUpdateOwnTableView` | change name, state or sharing |
| `toolsDeleteOwnTableView(id)` | delete a view |
| `toolsSaveDefaultColumnsTableView` | create or replace the default view's columns |

These are the only writes. The generated admin screen of the module is read-only, so an administrator cannot bypass the ownership rules.

### Deleting an account

When an account is deleted, its personal views, default included, are deleted, and its shared views stay with no owner. Only the `tools` listener reacts to the `iam.account.deleted` event, with no IAM import.

## When it applies

- A user wants the same columns in every browser, or a list view a colleague can open.
- You wonder why a shared view does not appear for an account: check its direct tenants, `dAncestorTenants` and the read permission of the list.
- You bind your own storage for column layouts by implementing `DataTableLayoutStore`.

## Trade-offs and limits

- **Column layouts in `localStorage` are not migrated.** With `tools` installed, each user starts from the default layout.
- **Ancestors refresh at token issuance.** Re-parenting a tenant changes which shared views an account sees at its next sign-in, never which data it reads.
- **Orphan rows are possible.** The deletion listener is not transactional. If it fails after the account is gone, the personal views stay invisible and the error is logged.
- **A hub does not clean views.** A satellite never receives the deletion event of a hub account.
- **The layout arrives after the first render.** The toggle applies the server layout when it arrives, so a flash is possible.

## Related

- [Data table working state](../../frontend/data-table-working-state/) — the `tableId`, the URL form of the state and the parser.
- [Tenant scope](../tenant-scope/) — `dTenants` as the data scope and `dAncestorTenants` as visibility only.
- [Data table working state reference](../../../reference/frontend/data-table-working-state/) — the layout store port and storage keys.
