---
title: Saved table views
description: How the tools bounded context stores the views of a list on the server — personal, shared by tenant and the account's active-view pointer — who sees them and who edits them.
---

## Why this exists

A list's configuration is more than its rows: the filters a user composed, the sort, the columns they hid or pinned. Kept only in the browser, that configuration is lost on another device and cannot be handed to a colleague. The account's `meta` cannot hold it either, because only the owner reads it and an item is never replaced, so a view shared with a team would have nowhere to live.

The table-view capability of the `tools` bounded context is the server side of that need. One row is one named view of one list, identified by its [`tableId`](../../frontend/data-table-working-state/).

## How it works

### What a view holds

A `ToolsTableView` row has a `tableId`, a `name`, an owner account, an `isShared` flag, a tenant (only when shared), an `isDefault` flag, an `activeViewId` and a `state`. The state has exactly three optional keys, in the same form the URL uses:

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

### The default row and the active view

Each account has at most one automatic **default** row per `tableId`. It is not a view the user sees: it holds only `activeViewId`, the id of the view the account last chose for that list, so a new session starts from it and the choice follows the account across browsers. Its `state` stays empty. Its id is derived from the account and the `tableId`, and it is written with an upsert, so two concurrent writes converge on one row.

`activeViewId` is a plain id with no foreign key on purpose. A view can stop being visible without being deleted (its owner unshares it, for example), and a foreign key would cover only deletion. The client resolves the pointer against the views the account can see and falls back to «Vista predeterminada» when it is not among them (see [Saved views manager](../../frontend/table-views-manager/)). `null` means «Vista predeterminada», the list's own declared columns, which is never stored.

Column changes made by hand (visibility, order, pinning) do not reach the server: they last for the browser tab session. Only the active view travels.

### Operations

| GraphQL operation | Purpose |
| --- | --- |
| `toolsGetVisibleTableView(tableId)` | the views of one list the account may see, default first |
| `toolsCreateOwnTableView` | create a personal or shared view |
| `toolsUpdateOwnTableView` | change name, state or sharing |
| `toolsDeleteOwnTableView(id)` | delete a view |
| `toolsSetActiveTableView(payload)` | record the account's active view of a list (`tableId`, `viewId` or `null`) in its default row |

These are the only writes. `set-active` only ever touches the caller's own default row and needs the read permission of the list; it does not check that `viewId` is visible, because the pointer never grants access to another view. The module has no administration screen and no generic read API: these five operations are the whole surface, so no permission can bypass the ownership rules. Its only permission is `tools.tableView.share`.

### Deleting an account

When an account is deleted, its personal views, default included, are deleted, and its shared views stay with no owner. Only the `tools` listener reacts to the `iam.account.deleted` event, with no IAM import.

## When it applies

- A user wants the same filter, sort and columns in every browser, or a list view a colleague can open.
- You wonder why a shared view does not appear for an account: check its direct tenants, `dAncestorTenants` and the read permission of the list.

## Trade-offs and limits

- **Old default rows keep an unused `state.columns`.** The server column path was removed; nothing reads that key and no cleanup runs. Column layouts in `localStorage` are abandoned too.
- **Ancestors refresh at token issuance.** Re-parenting a tenant changes which shared views an account sees at its next sign-in, never which data it reads.
- **Orphan rows are possible.** The deletion listener is not transactional. If it fails after the account is gone, the personal views stay invisible and the error is logged.
- **A hub does not clean views.** A satellite never receives the deletion event of a hub account.
- **A colleague's deletion changes your next entry.** If your active view is a shared view that its owner deletes or unshares, the next time you open the list its filter and sort are cleared, with a notice. Your session's columns are kept.

## Related

- [Data table working state](../../frontend/data-table-working-state/) — the `tableId`, the URL form of the state and the parser.
- [Tenant scope](../tenant-scope/) — `dTenants` as the data scope and `dAncestorTenants` as visibility only.
- [Saved views manager](../../frontend/table-views-manager/) — the selector, the dialogs and how a view is applied.
- [Data table working state reference](../../../reference/frontend/data-table-working-state/) — the stores' ports and storage keys.
