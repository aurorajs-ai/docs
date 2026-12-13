---
title: Maintain the process catalog
description: Bootstrap the process catalog of a bounded context, add or change a process, mark it in the manual and validate the result with the commands and scripts the project ships.
---

## Goal

Keep `blueprint/<bc>/processes.yaml` true to what the bounded context lets a user do, and keep the manual narrating every active process.

## Before you start

- You know what a process is and how it differs from a rule and from a manual chapter. Read [Process catalog](../../../concepts/workflow/process-catalog/) first.
- Every step of the process has a guided action in `blueprint/<bc>/actions.yaml` of the bounded context (see [Guided actions](../../../concepts/frontend/guided-actions/)). A `planned` process only needs the ids.
- The business rules a process cites exist in the rules index. A process never cites a derogated rule.

## Steps

1. **Bootstrap a bounded context that has no catalog.** In Claude Code, run `/processes:document <bc>`. It reads the navigation tree, the guided actions, the manual chapters, the PRDs of the dossier, `CONTEXT.md` and the business rules, drafts the catalog and migrates the flow prose of `CONTEXT.md`. One run per bounded context, one pull request per bounded context.

2. **Add or change a process by hand.** Edit `blueprint/<bc>/processes.yaml`:

   ```yaml
   processes:
     - id: grant-access
       goal: Una persona entra en la aplicación y solo ve lo que su rol permite.
       steps:
         - { action: create-role, optional: true }
         - { action: create-account }
       rules: [BR-IAM-ROLE-004]
       status: planned
   ```

   Use a kebab-case English `id`, a one-sentence Spanish `goal`, ordered steps, each the kebab-case id of an action of the same bounded context, and only the rule ids that limit the path. Put a condition or a branch in a rule, never in a step. If a step has no action yet, declare an `open` action for its screen in `blueprint/<bc>/actions.yaml`, with a `label` for every language of the manual:

   ```yaml
   - id: open-tax
     route: /fiscal/tax
     kind: open
     label: { es: Abrir los impuestos, en: Open the taxes }
   ```

3. **Flip a process to `active` when it ships.** In the pull request that ships it, change `status` to `active` and add the marker to the manual, in the same change:

   ```markdown
   ## Grant access to a person

   <!-- process: grant-access -->
   ```

   The marker goes on the H2 of the chapter whose route is the one of the action of the process's first mandatory step, in every language the bounded context documents. See [Write a manual chapter](../../frontend/write-a-manual-chapter/).

4. **Retire a process instead of deleting it.** Set `status: retired` and keep the entry so its id is never reused. A retired process must have no marker in the manual.

5. **Validate.** From the project root:

   ```bash
   pnpm processes:validate
   pnpm manual:compile
   ```

6. **Check a change against the catalog.** In Claude Code, `/processes:check` validates the working tree, `/processes:check --branch <name>` a branch against `main`, and `/processes:check --pr <number>` a pull request. It reports `sin cambios` or the ids it updated.

## Verify it worked

- `pnpm processes:validate` and `pnpm manual:compile` both pass.
- Every `active` process has exactly one marker per language of its bounded context.
- A bounded context with active processes and no manual folder only produces a warning, which lists those processes.

## Troubleshooting

- **A step is reported as unknown.** Every step of an `active` process must name an action declared in `actions.yaml` of the same bounded context. Fix the id, declare the action, or keep the process `planned`.
- **A step is rejected because it uses `screen`.** A step is `{ action: <id> }`. Replace `screen: <bc>.<module>` with the id of an action of that screen (declare an `open` action for it if none exists) and run `pnpm processes:validate` again.
- **A rule id is reported as unknown or derogated.** The id must exist in the business-rules index, and an `active` process may not cite a derogated rule.
- **The compile reports a missing or stray marker.** Every `active` process needs one marker per language, and a marker may name only an `active` process of the catalog.
- **A key is rejected.** The schema allows only `id`, `goal`, `steps`, `rules` and `status`, and `action` and `optional` on a step.

## Related

- [Concept: Process catalog](../../../concepts/workflow/process-catalog/)
- [How-to: Maintain the business-rules catalog](../maintain-business-rules/)
