---
title: "Cell renderers"
sidebar:
  order: 3
description: "How the data-table dispatches by property type and renders each cell through a dedicated component under `cells/`, and how to override the rendering per column."
---

## Why this exists

The Aurora data-table is built on TanStack Table, which only `@aurora` imports: generated and hand-written code reach it through the `Aurora*` names of the engine facade (see [The @aurora import surface](../aurora-import-surface/#the-table-engine-is-reached-only-through-the-facade)). For each column, the codegen decides what to render in each cell. The default is plain string coercion: whatever value sits in the row at that key gets stringified and printed. That works for a `varchar` or a `text` property — it falls flat for everything else. A boolean shows as the literal `true` / `false`. A date shows as an ISO timestamp. An enum shows as its raw key. None of those are usable on a list page.

The fix is per-type cell renderers. Each one takes the row's value, knows what shape it has, and emits the visual treatment that fits — an icon for booleans, a localized date for timestamps, a colored badge for enum values. The codegen dispatches by property type so the right renderer is wired automatically; the developer overrides per column when the default does not fit.

## How it works

### Two kinds of components under the data-table

The frontend lib at `@aurora/components/data-table/` distinguishes two roles:

- **`cells/`** — components rendered through `auroraRenderComponent` whose only job is to **format a value for display**. They consume the row's value via `injectAuroraRenderContext<AuroraCellContext<T, V>>()` (or `AuroraHeaderContext<T, V>` for header cells) and have no side effects on the table state.
- **`components/`** — components that compose the toolbar or mutate the table's state. Selection toggles, sort buttons, pagination controls, column visibility, filter UI. They depend on the table mutation API (`AuroraTable<T>`, `setColumnVisibility`, `toggleAllRowsSelected`, …).

Anything that calls an `AuroraTable<T>` setter belongs in `components/`, even if it happens to be rendered through `auroraRenderComponent`. Anything that just reads a value and renders it belongs in `cells/`.

### Dispatch by property type

The codegen of `<mod>.columns.ts` walks each property of the aggregate and picks a cell based on the property type. Today the dispatch covers:

| Property shape                       | Cell                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `boolean`                            | `auroraRenderComponent(BooleanCell, { inputs: {} })`                          |
| `id` + `relationship: many-to-one`   | `accessorKey: '<rel>.name'` with auto-include |
| anything else                        | `(info) => \`${info.getValue<string>()}\`` — plain string coercion            |

The `cells/` family is designed to grow: future renderers (`DateCell`, `BadgeCell`, `CurrencyCell`, `EnumCell`, …) will take over from the string fallback for their respective types as each lands.

### The `BooleanCell` reference implementation

`BooleanCell` is the canonical example of the contract:

- Lives at `@aurora/components/data-table/cells/boolean-cell.component.ts`. Selector `au-boolean-cell`. `ChangeDetectionStrategy.OnPush`. Generic over `T`.
- Defaults: `lucideCheck` + `text-emerald-600` for `true`, `lucideMinus` + `text-muted-foreground/60` for `false`.
- Override inputs: `trueIcon`, `falseIcon`, `trueClass`, `falseClass`. All have defaults.
- Accessibility: the `<ng-icon>` carries `aria-label="true"` or `aria-label="false"`.

### Customizing per column

To change the rendering of one column, edit the `cell:` factory in the generated `<mod>.columns.ts` and pass overrides through `inputs:`:

```typescript
{
  accessorKey: 'isLocked',
  // ...
  cell: () => auroraRenderComponent(BooleanCell, {
    inputs: { trueIcon: 'lucideLock', trueClass: 'text-amber-600' },
  }),
}
```

That edit will produce a `.origin` file on the next regeneration — accept the merge to keep your customization. There is no YAML field for overrides today; the override path is TypeScript on the generated columns file.

### Authoring a new cell renderer

When you add `DateCell`, `BadgeCell`, or anything similar, two rules:

1. **Place it under `cells/` and re-export from the barrel chain** (`cells/index.ts` → `data-table/index.ts` → `@aurora`). Anything that mutates table state stays in `components/`.

2. **Read the value with a getter, as `BooleanCell` does.** Inject the context once with `injectAuroraRenderContext<AuroraCellContext<T, V>>()` and call `getValue()` from a getter, so the read happens on every change detection pass.

   ```typescript
   private readonly context = injectAuroraRenderContext<AuroraCellContext<T, boolean>>();

   protected get value(): boolean {
     return this.context.getValue();
   }
   ```

## When it applies

- A list shows literal `true` / `false` for a boolean column — that is the legacy string fallback. Regenerate the module and the column switches to `BooleanCell`.
- You want a non-default icon or color on one boolean column (a "locked" account, a "deprecated" feature flag) — edit the generated `cell:` factory and accept the `.origin` review on regeneration.
- A future SPEC ships a new cell renderer (`DateCell`, `EnumCell`, …). Regenerate and the matching property type picks it up automatically.
- You are contributing a new cell renderer to the framework. It belongs in `cells/`; if it has any `AuroraTable<T>` mutation, it belongs in `components/` instead.

## Trade-offs and limits

- **No YAML hook for overrides.** There is no `widget.cellIcon` or `widget.cellColor` field. Overrides are applied in TypeScript on the generated `<mod>.columns.ts` and reviewed via `.origin` on regen. A YAML hook is a future SPEC.
- **One renderer per type.** Booleans always render as `BooleanCell` unless you override per column. There is no per-property "render-as" YAML hint — the dispatch is by property type alone.
- **Booleans drop `searchable`.** Text search over the literal `true` / `false` is not useful, so the codegen omits the flag on boolean columns.
- **The split is enforced socially, not technically.** Nothing prevents a contributor from putting a state-mutating component under `cells/`. The convention is documented; reviewers police it.

## Related

- [Upgrade to the TanStack Table 9 facade](../../../guides/frontend/upgrade-the-table-engine/) — move hand-written columns and cells to the `Aurora*` names.
- [Configure a frontend module](../../../guides/frontend/configure-a-frontend-module/) — the broader workflow this concept fits into.
