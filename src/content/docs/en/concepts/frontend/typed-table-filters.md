---
title: "Typed table filters"
description: "Why a list column filters by its data type, how conditions combine in AND/OR groups, how a relation is filtered by record and restored from the URL before the first fetch, and what the design leaves out."
---

## Why this exists

A column filter that offers free text for everything is wrong for most columns. You cannot ask for invoices between two dates, amounts from 100 to 500, status "draft or posted" or a supplier picked by name. And a text filter on a related record's name is ambiguous: two legal entities can share a display name.

Typed filters fix this with two ideas:

- Every filterable column declares **one filter type**. The type fixes the control the user sees, the operators it offers, the values the URL accepts and the query it compiles to.
- Conditions form a **tree** of AND/OR groups, not a flat list joined by AND. The tree is the same value in the UI, in the URL and in the query.

## How it works

### One type per column, derived from the data

The filter type comes from the property type in the module YAML, so the YAML declares nothing for it. A `date` property gets a date range, an `enum` a multi-select of its options, a `boolean` a Yes / No selector, a many-to-one a search over the related records. Types that have no sensible filter (`json`, `blob`) are simply not filterable. The full mapping is in the [reference](../../../reference/frontend/typed-table-filters/).

On the column the type is plain data. A column is `filterable` only if it also declares its `filter`, and the type checker rejects one without the other, so a hand-written column cannot silently fall back to text.

### The filter tree

A filter is a tree. A **leaf** is one condition: a column, an operator and a value. A **group** joins its children with one operator, AND or OR. The root is always a group, and a group may hold one level of subgroups.

```text
status is one of (draft, posted)
AND ( amount = 100 OR isPaid = No )
```

Two rules keep the meaning predictable:

- **One operator per group.** To mix AND and OR you add a subgroup; the builder gives it the opposite operator to its parent, which is the reason a subgroup exists.
- **A range is one leaf.** `between` carries both bounds, and an empty bound is open ("from this day on"). Two separate "from" and "to" leaves would read as "from X OR to Y" inside an OR group.

The builder opens in a side panel and edits a **draft**. Nothing reaches the list until the user applies it, except Clear, which removes the applied filter at once. Closing the panel with X, Esc or a click outside keeps the draft for the next opening; Cancel discards it.

The toolbar shows a split button. The first part opens the panel. The second part exists only while a filter is applied, shows how many top-level conditions there are and opens a popover with one chip per top-level node and a Clear button. A subgroup is one chip, and removing a chip removes that whole node, so it never turns an OR into an AND. Chips live in the popover, not in the toolbar, so the table does not shift when a filter changes.

### The same tree in the URL

The tree travels in the `filter` URL parameter described in [Data table identity and working state](../data-table-working-state/). The parser validates each leaf against its column's type: the operator must belong to the type and each value must have the right shape (a number, a real calendar day, one of the declared options, a uuid). Anything invalid discards the whole filter with a notice, as before. The builder enables Apply only when the parser would accept the draft, so the URL can always restore what the user applied.

### Relation columns filter by record, not by text

A many-to-one column (for example `legalEntity.name`) is filtered by picking records by name in an asynchronous search select. The condition keeps their **ids**, and the query filters on the foreign key (`legalEntityId`), not on the display text. The column still shows names, and partial name search stays in the global search box.

Names are never stored in the tree or in the URL, only ids. The list component owns the data source that turns ids into names, because the target module's list configuration comes in as data and the framework layer stays free of any bounded-context knowledge.

### Restoring a relation filter before the first fetch

A saved URL may hold ids that were deleted since. To avoid showing a page that later changes, the list does not fetch first:

1. The route resolver parses the URL and finds a relation condition. It reports the filter as *deferred* (not yet decidable) and skips the first fetch.
2. The component starts with its loading state and looks the ids up in the target module.
3. If every id exists, the filter is applied and the table fetches once, with names already in the chips.
4. If any id is missing, the **whole** filter is discarded with a notice, and the table fetches once without it.

This reuses the deferral mechanism that custom-field columns already use.

## When it applies

- A generated list shows a filter button with typed controls: ranges, selectors, search over related records.
- You open or share a link whose `filter` parameter holds `between`, `in` or `or`.
- A list shows a notice that a filter was discarded after a related record was deleted.
- You write a list by hand and want the same filter behavior as a generated one.

## Trade-offs and limits

- **Two levels only.** A root group and one level of subgroups. Deeper trees are rejected by the parser; the URL stays bounded and the builder stays readable.
- **Whole-filter discard.** A missing related record or one invalid leaf drops the entire filter. Dropping a single branch of an OR would silently change the result.
- **`notIn` follows SQL.** "Is none of" excludes rows whose foreign key or enum value is empty (`NULL`). There is no "or is empty" option.
- **One lookup before the first fetch.** A list opened with a relation filter waits one round trip, and shows its loading state meanwhile.
- **Number precision.** Numeric values compile through `Number`, so a `bigint` beyond 2^53 loses precision.
- **Custom-field columns stay free text.** They keep the six text operators they had before; typed filters for them are not part of this change.
- **No filter on deep hand-written paths.** A column that reads a related field through a path with no foreign key of its own (for example `businessPartner.tenant.name`) is not turned into a relation filter.
- **Saved URLs from the previous format break once.** `greaterThan` or `lessThan` on a text column, or free-text operators on a relation column, are no longer valid. The filter is discarded with a notice.
- **Overlay surface in the neutral dark theme.** `--popover` now equals `--card`, so toggles and borders inside the filter panel, dialogs and menus are visible in dark mode.

## Related

- [How-to: Add typed filters to a list](../../../guides/frontend/add-typed-filters-to-a-list/) — how a column gets its filter and how to wire a hand-written list.
- [Reference: Typed table filters](../../../reference/frontend/typed-table-filters/) — types, operators, value rules and the leaf shape.
- [Data table identity and working state](../data-table-working-state/) — the URL parameter, the parser and the deferral mechanism.
- [Theme palettes](../theme-palettes/) — how the active palette defines the surfaces.
