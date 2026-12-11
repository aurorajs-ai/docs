---
title: Configure a frontend module
description: "End-to-end recipe for a generated frontend module — pick the detail shell, choose widgets, lay out the form, opt into embed mode, and regenerate."
---

## Goal

Take a freshly-scaffolded frontend module and configure it through its `*.module.yaml` so the regenerated form, list, and detail come out with the right shell, the right relational widgets, the right layout, and the right child-embed wiring — without hand-editing the generated code.

## Before you start

- A scaffolded module under `blueprint/<bounded-context>/<module>.module.yaml`.
- The `catalyst` CLI available locally (`catalyst generate front module --force` works).
- Translation files for the bounded context and module — Aurora generates the structure but never the strings.

## Steps

1. **Pick the detail shell.** The optional `front.detailMode` field on the module's YAML accepts `view` (default) or `dialog`. Choose by use case: long forms, deep links, and many tabs → `view`; small lookups where inline editing wins → `dialog`. View mode emits `*-detail.component.ts` plus `/new` and `/edit/:id` routes; dialog mode skips the detail file and embeds an `<hlm-dialog>` over the list. Concept: [Detail mode: view or dialog](../../../concepts/frontend/detail-mode/).

2. **(Dialog mode only) Size the dialog.** The optional `front.dialogWidth` field accepts `sm`, `md` (default), `lg`, `xl`, or `full`. It is only read when `front.detailMode: dialog` — leave it unset in view mode. Pick a wider token for a form with more fields that needs room from the start; the default `md` fits a typical form. Concept: [Detail mode: view or dialog](../../../concepts/frontend/detail-mode/#sizing-the-dialog-with-frontdialogwidth).

3. **Configure relational widgets.** For each FK or relationship, declare `widget.type` based on the option-set size and the UX you want:

   | `widget.type`                       | Best for                                                          |
   | ----------------------------------- | ----------------------------------------------------------------- |
   | `select`                            | many-to-one with up to ~20 options                                |
   | `multiple-select`                   | many-to-many with up to ~20 options                               |
   | `search-select`                     | many-to-one, 50–500 options, sync filter (preloaded)              |
   | `multiple-search-select`            | many-to-many, 50–500 options, sync filter                         |
   | `async-search-select`               | many-to-one with 1000+ options, server-side paginated search      |
   | `async-multiple-search-select`      | many-to-many with 1000+ options, server-side paginated search     |
   | `grid-select-element`               | many-to-one picked in a server-paginated dialog                  |
   | `grid-select-multiple-elements`     | many-to-many rendered as a multi-row table picker                 |
   | `grid-elements-manager`             | one-to-many CRUD embedded inside the parent's detail              |

   On a many-to-one relation, `select`, `search-select`, `async-search-select` and `grid-select-element` show a clear button («×») that sets the value to `null`, unless the relation is `nullable: false`. Declare nothing for it.

   `grid-select-element` opens a dialog that pages, sorts and searches on the server, so the target table is never loaded whole into the form. Declare nothing beyond `widget.type: grid-select-element` and the `relationship`: the dialog columns and the searchable ones come from the standalone columns the TARGET module declares, and the search reaches the relation columns of the target too. There are no per-column filters in the picker. The trigger shows the label of the record's linked value, built from the target's `front.displayField`, never from the page currently loaded. Two things to know:

   - The target must expose a paginated read: its `LIST_CONFIG` feeds the picker, so a target that excludes pagination fails type-checking at generation.
   - On a `hasTenant: true` module, the record read loads the picker relation, so declare `relationship.traversableInTenantScope: true` on it yourself ([Scope a module by tenant](../../backend/scope-a-module-by-tenant/)).

   For a free-text `string[]` the user types (not a closed set to pick from), use a string-list widget instead. Both render the `<au-string-list>` control and are valid **only** on `type: array` with `arrayOptions.type: varchar`; any other declaration aborts generation before a file is written, and the error names the property.

   | `widget.type`        | Renders                                                              | Pick it when                                                              |
   | -------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
   | `dialog-string-list` | A one-line summary that opens a dialog                               | The form is dense, or already inside a dialog (`front.detailMode: dialog`) |
   | `inline-string-list` | A collapsible panel inside the form; every change applies at once    | The detail page has vertical room for the list                            |

   ```yaml
   - name: redirectUris
     type: array
     arrayOptions:
       type: varchar
     widget:
       type: dialog-string-list
   ```

   The YAML has no keys for sorting, bulk add or validation; the generated field uses the control's defaults, and its texts come from the root `StringList.*` i18n keys. An array with no `widget` renders nothing in the form.

4. **Group and tab the form.** `widget.group` clusters related fields visually inside the form (one wrapper per group, each with its own auto-expand pass). `widget.tab` spreads fields across `<hlm-tabs-content>` panels. Both are independent containers — span math never crosses between them.

5. **Tweak field widths.** The default span table covers most cases — `boolean` / `date` / `time` → 3, numerics → 4, `varchar` by `maxLength` (≤30 → 4, 31–80 → 6, >80 → 12), `text` and grid relations → 12. Override per property with `widget.span: 1–12` when the default does not fit. The last field of an incomplete row auto-expands to fill the gap. Concept: [Form field widths](../../../concepts/frontend/form-field-widths/).

6. **(Optional) Add a help tooltip to a field.** Declare `widget.hint` with a `text` and, optionally, an `example`. It adds an info icon beside the label of any labelled form field (scalars, enums, booleans and relationship selects), with or without a `widget.type`:

   ```yaml
   - name: service
     type: varchar
     widget:
       hint:
         text: SAP OData service that exposes the data.
         example: API_BUSINESS_PARTNER
   ```

   Regenerate, then edit the seeded translation keys. The form never reads the YAML text: it reads `<Field>Hint` and `<Field>Example` from `frontend/public/i18n/<bc>/{en,es}.json`, where the generator writes the YAML text add-if-missing in both languages. After the first run the JSON owns the text, so translate the Spanish value by hand, and know that editing the YAML later does not change a key that already exists. The property `description` and `example` never become a tooltip.

7. **Lock the fields the user must not edit with the YAML flag, not by hand.** A value the server owns (a lifecycle status, a database default) is `readOnly: true`. The generated form then has no control, model entry or validator for it. Do not delete the control from the generated form instead: the validator stays behind, and a required one leaves the form invalid with nothing the user can fill in. A value the client supplies once, at creation, and never changes afterward is `createOnly: true`: the form renders it disabled in `edit` mode and leaves it out of the saved payload. A purely visual lock is not a schema flag. See [Property writability](../../../concepts/backend/property-writability/).

8. **(Optional) Opt the module into embed mode.** If this module is a CHILD that should be edited inside its parent's detail, declare `front.embedSupport: true` at the top level. The codegen then emits the polymorphic list (`mode: 'standalone' | 'embed'`), the form-embed component, and the embed columns factory. The PARENT's YAML separately declares `widget.type: grid-elements-manager` on the property pointing here. Concept: [Embed mode (parent-child)](../../../concepts/frontend/embed-mode/). Recipe: [Implement a grid-elements-manager widget](../implement-grid-elements-manager/).

9. **(Optional) Keep a child module out of the sidebar.** A module managed from its parent's detail through embed mode still gets its own sidebar entry by default. Declare `front.hideFromNavigation: true` and the next `catalyst generate` adds no entry for it to `<bc>.navigation.ts`. The default is `false`, and the routes are still generated. The flag never removes an entry that already exists: that file is hand-editable, so delete the old entry by hand.

   ```yaml
   front:
     embedSupport: true
     hideFromNavigation: true
   ```


10. **Label a relational selector with a field of a relation.** A selector shows the target's `front.displayField`. To show a field of a to-one relation of the target, put a path placeholder in that template, in the TARGET module's YAML: `front.displayField: '{tenant.name} ({tin})'`. The path is the declaration: every selector of that target loads `tenant` and shows it in the label, with no other key to set. Keep at least one flat placeholder (`{tin}`), one hop only, and on a `hasTenant: true` target mark the relation `traversableInTenantScope: true` yourself. Rules and limits: [Module YAML keys](../../../reference/module-yaml/#front-keys). Regenerate the target and every module that selects it (step 12). A placeholder that names a field the target does not have is caught at compile time only by `multiple-select`; for `select` and the `search-select` family it renders empty at runtime.

11. **Customize fields beyond the YAML's reach.** The form-component template emits `AURORA:FORM-FIELDS-START/END` markers around the field block. Anything you write inside that region survives regeneration byte-for-byte — custom validators, hand-tuned field reorderings, freeform markup, anything the layout cannot express declaratively. Concept: [Preservation regions](../../../concepts/frontend/preservation-regions/).

12. **Regenerate.**

   ```bash
   catalyst generate front module --name=<bounded-context>/<module> --force
   ```

   For embed scenarios, regenerate the **child first** so the parent's regen can read the child's YAML with `embedSupport: true` already in place.

13. **Add the translation keys.** Aurora ships `Aurora.NoResults` for empty states; everything else is on you. Field labels, list column headers, the embed widget card title, and the form section labels all come from your transloco files using keys derived from the bounded context, module, and aggregate names.

## Verify it worked

- Run `pnpm dev`, navigate to the module's list, and confirm: rows show local fields plus a column for each many-to-one FK (`<rel>.name`), search and filter cover all searchable columns including FK columns, and pagination works.
- Open detail in `edit` mode and confirm the form layout, the relational widgets, the tabs and groups, and any embedded child sections behave as you declared.
- Open detail in `new` mode and confirm — for embed setups — that the embedded child widget is hidden until the parent is saved.
- For dialog mode, confirm `/new` and `/edit/:id` are NOT routable; create and edit only happen inside the dialog.

## Troubleshooting

**Regen fails with "target lacks `embedSupport: true`".**
The parent's regen reads the child's YAML during validation. Add `front.embedSupport: true` to the child YAML and regenerate the child first, then rerun the parent.

**The embed widget never renders.**
Check the parent's `front.detailMode`. If it is `dialog`, the codegen logs a warning and omits the widget to avoid a dialog-in-dialog stack. Switch the parent to `view`.

**A relational dropdown is empty when the page loads.**
The route resolver pre-loads option lists in parallel. If your custom list-config or detail-config trims away the relational fetch, the form has nothing to render. Confirm `<rel>Options` is in `route.snapshot.data` for the affected relation.

**Search misses an FK column.**
The codegen sets `searchable: true` on FK columns by default. If a manual override left `searchable: false`, regenerate the columns file (it is now codegen-owned).

**A preservation region is dropped on regen.**
The template stopped declaring that region upstream. Rescue your content from git history; there is no automatic migration. See [Preservation regions](../../../concepts/frontend/preservation-regions/).

**`widget.span` does not affect the layout on a `grid-elements-manager`.**
Expected — the widget is a section, not a field, and always renders full-width. The codegen emits a warning when `span` is declared on it.

## Related

- [Detail mode: view or dialog](../../../concepts/frontend/detail-mode/) — the shell decision.
- [Form field widths](../../../concepts/frontend/form-field-widths/) — the grid system.
- [Embed mode (parent-child)](../../../concepts/frontend/embed-mode/) — the parent-child model.
- [Preservation regions](../../../concepts/frontend/preservation-regions/) — owning a slice of generated code.
- [Property writability](../../../concepts/backend/property-writability/) — what `readOnly` and `createOnly` do on the form and on the API.
- [Implement a grid-elements-manager widget](../implement-grid-elements-manager/) — focused recipe for the embed widget.
- [`catalyst generate` reference](../../../reference/cli-commands/generate/) — every flag and argument.
