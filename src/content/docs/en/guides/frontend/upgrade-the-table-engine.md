---
title: Upgrade to the TanStack Table 9 facade
description: Move an Aurora application to TanStack Table 9 by regenerating its frontend modules and replacing hand-written TanStack imports with the Aurora names exported by @aurora.
---

## Goal

Bring an existing application to the version of Aurora that uses `@tanstack/angular-table` 9 behind the `@aurora` facade, so that no application code imports the table engine directly.

## Before you start

- The application was created with `catalyst new` and its tracked files are committed: `catalyst upgrade` refuses a dirty tree. See [Install and upgrade packages](../../workflow/install-and-upgrade-packages/).
- You know which hand-written files import `@tanstack/angular-table`. Generated modules need no manual edit: regenerating them is step 2.

## Steps

1. **Upgrade the scaffold.** The merge brings the new framework code and the `@tanstack/angular-table` 9 dependency.

   ```bash
   catalyst upgrade
   pnpm install
   ```

2. **Regenerate every frontend module.** The generated list, columns and cells import `auroraRenderComponent` from `@aurora` instead of TanStack. Repeat the command for each module and accept the `.origin` review so your customizations survive.

   ```bash
   catalyst generate front module --name=<bounded-context>/<module>
   ```

3. **Replace each hand-written TanStack import** with the `@aurora` name:

   | TanStack 8 import            | `@aurora` name                |
   | ---------------------------- | ----------------------------- |
   | `flexRenderComponent`        | `auroraRenderComponent`       |
   | `injectFlexRenderContext`    | `injectAuroraRenderContext`   |
   | `FlexRender` (in `imports:`) | `AuroraRender`                |
   | `CellContext<T, V>`          | `AuroraCellContext<T, V>`     |
   | `HeaderContext<T, V>`        | `AuroraHeaderContext<T, V>`   |
   | `ColumnDef<T, V>`            | `AuroraColumnDef<T, V>`       |
   | `Table<T>`                   | `AuroraTable<T>`              |
   | `Row<T>`                     | `AuroraRow<T>`                |
   | `Column<T, V>`               | `AuroraColumn<T, V>`          |

   The Aurora aliases fix the engine's new first type parameter (the feature set), so you write the same generics as before.

4. **Rename the pinning zones in hand-written engine calls.** `left` and `right` become `start` and `end` (`setColumnPinning({ start, end })`, `column.pin('start')`). Stored column layouts and saved views keep their `{ left, right }` shape: `@aurora` converts them, so you migrate no data.

5. **Check the selection checkbox.** In TanStack 9, `getIsSomeRowsSelected()` changed meaning. A "select all" checkbox that sets `indeterminate` must compute it as `table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()`.

6. **Call table presets from an injection context.** `useDataTable` and the presets built on it now call `injectTable` and inject `TranslocoService`. Call them in a constructor or field initializer of a component, and make sure `TranslocoService` is provided.

## Verify it worked

- No file outside `frontend/src/@aurora` imports the engine:

  ```bash
  grep -rn "@tanstack/angular-table" frontend/src --include='*.ts' --exclude-dir=@aurora
  ```

  The command prints nothing.
- The frontend builds without type errors and the lists render, sort and paginate in the browser.

## Troubleshooting

- **A symbol you import from TanStack has no `Aurora*` alias.** The facade exposes only the names in the table above. Check `@aurora/components/data-table/lib/table-engine.ts` before importing the engine from application code.
- **`TS2307` on an `@aurora/<path>`.** The subpath is not a declared surface. Import from `@aurora`, as in [The @aurora import surface](../../../concepts/frontend/aurora-import-surface/).
- **Pinned columns do not reorder.** Reordering writes both `setColumnPinning` and `setColumnOrder`; see [Column pinning](../../../concepts/frontend/tanstack-column-pinning/).

## Related

- [Concept: The @aurora import surface](../../../concepts/frontend/aurora-import-surface/#the-table-engine-is-reached-only-through-the-facade)
- [Concept: Cell renderers](../../../concepts/frontend/cell-renderers/)
- [Concept: Column pinning (TanStack)](../../../concepts/frontend/tanstack-column-pinning/)
