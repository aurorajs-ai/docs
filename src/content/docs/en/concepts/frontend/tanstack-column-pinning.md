---
title: "Column pinning (TanStack)"
sidebar:
  order: 8
description: "Why pinning a column does not move it — and how the data-table reorders pinned columns by writing to both `setColumnPinning` and `setColumnOrder`."
---

## Why this exists

TanStack Table powers the Aurora data-table. Its column-pinning API is built around two state slices that look like one when you read the docs at first pass: `columnPinning.start` (and `.end`) and `columnOrder`. Since TanStack Table 9 the zones are named `start` and `end` (logical edges) instead of `left` and `right`. Mixing them up is the difference between a column moving where you wanted it and the column refusing to budge.

The sentence that costs the most debugging time: **listing a column in `columnPinning.start` pins it to the start edge, but it does not by itself reorder the pinned zone.** Aurora keeps the visual order in `columnOrder` (or, when `columnOrder` is empty, in the declarative order of the `columns` array passed to the table).

If you want to drag a pinned column to a new spot inside the pinned zone — or simply to introduce a deterministic ordering when several pinned columns coexist — you have to write to **both** state slices.

## How it works

### The two state slices

The engine reads two pieces of state to render a column:

| State                     | Job                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| `columnPinning.start`     | The column IDs anchored to the start edge under horizontal scroll.                                |
| `columnPinning.end`       | Same idea, anchored to the end edge.                                                              |
| `columnOrder`             | The visual order across the whole table (start-pinned, scrollable middle, end-pinned). When empty, falls back to the declarative order of `columns`. |

Render order is `[start-pinned] [scrollable] [end-pinned]`. Membership in a pin zone comes from `columnPinning`. Aurora writes the position within each zone to `columnOrder` too, so both slices always carry the same intent.

### The symptom

Imagine a table whose declarative `columns` array is `[actions, select, code, name, description]`. The user drags `name` before `code` inside the start-pinned zone. The naive call:

```typescript
table.setColumnPinning({
  start: ['actions', 'select', 'name', 'code'],
  end: [],
});
```

You expect the rendered row to read `Actions · Select · Name · Code · Description`. It does not. The DOM can still show `Actions · Select · Code · Name · Description`: the pinning flags moved (both `name` and `code` register as start-pinned), but the visual order follows `columnOrder`, or the declarative `columns` array while `columnOrder` is empty.

### The fix

Reorder is a two-write operation: pinning AND order, with the same intent on both:

```typescript
const newStickyOrder = ['actions', 'select', 'name', 'code'];
const end: string[] = [];
const scrollOrder = ['description'];

table.setColumnPinning({ start: newStickyOrder, end });
table.setColumnOrder([...newStickyOrder, ...scrollOrder, ...end]);
```

Aurora writes both calls with the same intent; the comment on the helper states that, without the `setColumnOrder` write, the visual order falls back to the declaration order of `columns`.

### Where Aurora applies it

`@aurora/components/data-table/components/column-toggle.component.ts` exposes a private `applyZoneReorder(stickyOrder, scrollOrder)` method invoked by the drag-drop handlers `onDropSticky` and `onDropScroll`. It reads the current `end` list, then calls `setColumnPinning({ start, end })` and `setColumnOrder([...start, ...scroll, ...end])`. The column list of the popover reads the pinned-start items from `columnPinning.start`, not from `columnOrder`.

## When it applies

- You implement a drag-and-drop reorder UI inside a pinned zone of a TanStack-based table — start-pinned actions, end-pinned summary, anything similar. Use `setColumnPinning` for membership and `setColumnOrder` for position.
- A `setColumnPinning({ start: [...] })` call seems to work for everything except the rendered order — the column still sits where it sat before. That is the symptom; add the matching `setColumnOrder` call.
- You are introducing programmatic control over which columns are pinned (e.g., a "default sticky" preset). Decide a deterministic order at the same time you decide membership and write both.

## Trade-offs and limits

- **Stored layouts keep `left` and `right`.** The persisted column layout (`DataTableLayoutStore` and saved views) keeps its `{ left, right }` shape. `@aurora` maps it to `{ start, end }` at the store boundary (`layoutPinningToEngine` and `enginePinningToLayout`), so no data migration is needed.
- **The two slices can drift.** A column ID can appear in `columnPinning.start` but be missing from `columnOrder` (or vice versa). TanStack tolerates the asymmetry — the column still renders — but the visual order falls back to declarative for whichever slice is incomplete. Keep the two writes paired in a single helper to avoid drift.
- **Helpers do not chain implicitly.** `setColumnPinning` does not call `setColumnOrder` for you, even when the new pinning value would be ambiguous without a matching order. The decoupling is intentional in TanStack — pinning and order are orthogonal concepts — but it is also why this trip-up shows up.
- **Declarative `columns` is your default order.** When `columnOrder` is empty, the table renders in the order of the `columns` array passed at construction. Do not rely on it after the user has interacted: once you call `setColumnOrder` once, the table starts honoring that array, and silently drifting back to declarative order is no longer an option.

## Related

- [Upgrade to the TanStack Table 9 facade](../../../guides/frontend/upgrade-the-table-engine/) — the `left/right` to `start/end` rename and what stays stable in stored layouts.
- [Cell renderers](../cell-renderers/) — the sibling concept that covers how each column's value is rendered (the WHAT). Pinning is the WHERE.
- [Configure a frontend module](../../../guides/frontend/configure-a-frontend-module/) — the broader workflow this lives inside.
