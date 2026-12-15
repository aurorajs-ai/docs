---
title: Rules engine
description: How the automation package lets administrators author business rules as decision tables over fields and actions a bounded context declares in code, and how one evaluation runs.
---

## Why this exists

Some business behavior changes faster than releases: "when the supplier is X and the channel is empty, forward the document to this address and hold it for three days". Hard-coding each rule means a developer and a deploy per change.

The rules engine splits the problem. The consuming bounded context declares in code what can be *compared* (fields) and what can be *done* (actions). Administrators combine them into rules, in a table, with no deploy. The engine knows no concrete field or action: it only evaluates.

## How it works

### What code declares, and what the client authors

| Declared by the consumer at boot | Authored by the administrator |
| --- | --- |
| An **entity** (the aggregate the rules are about) | **Decision tables**, and through them the rules |
| Its **fields**: code, label, value type, how to read the value | Which fields and operators each condition column uses |
| Its **actions**: code, label, typed parameters, the handler | Which actions each action column runs |
| Extra **operators** (the six built-in ones come with the engine) | Row values, order and activation |

Registration runs at boot, so a change to a declaration takes effect on the next start. It *ensures* the catalog: rows are created when missing, never deleted, and labels an administrator edited are never overwritten. For an existing field, action or operator it re-syncs only the metadata that code owns (a field's value type and line flag, an action's parameters, an operator's kind and accepted types) when it differs. A code dropped from the declaration stays in the catalog.

### The typed vocabulary

A field declares a value type: `TEXT`, `NUMBER`, `OPTIONS`, `REFERENCE` or `BOOLEAN`. Values are always stored as text or codes, so a `BOOLEAN` field is compared as `'true'` or `'false'`. `OPTIONS` and `REFERENCE` fields declare an options resolver that answers `{ code, label }` pairs for a search text or a list of codes, and nothing else the consumer holds. The catalog stores only the types, so the admin screens render one control per field without reading code.

A **line field** (`isLine`) resolves to the list of positions of a document, such as invoice lines. A condition on it holds when *any* position satisfies it.

An action declares typed parameters (`TEXT`, `MULTILINE_TEXT`, `NUMBER`, `OPTIONS`, `REFERENCE` or `EMAIL_LIST`, each required or not). `BOOLEAN` is a field type only.

Operators declare how many operands they take (`NONE`, `SINGLE` or `LIST`) and which field value types they accept. The built-in six are `EXISTS`, `NOT_EXISTS`, `EQUALS`, `NOT_EQUALS`, `IN` and `NOT_IN`. The save rejects a condition column whose operator does not accept the type of its field.

### Decision tables

The client composes rules in a table, not one by one:

- A **definition** belongs to one entity and has a name, an optional description (documentation only) and a position among the entity's definitions.
- Its **columns** are either *condition* columns (a field, an operator and an optional list of allowed values) or *action* columns (an action type).
- Each **row** has an active flag, a *stop here* flag and an order. A cell is where a row meets a column: a value for a condition, parameters for an action. An absent cell means "any value" for a condition and "no action" for an action.

Saving a definition generates **one rule per row**, with its conditions and actions, atomically. The generated rule, condition and action modules are read-only through the API: the only write doors are saving, reordering and deleting a definition. The panel for this is hand-written, not generated.

### One evaluation

The consumer calls `evaluate(entityType, item, options, context)` when its own process decides. `context` is required and carries `accountId`: the account that caused the evaluation, or `null` when the system acted.

1. The engine reads the active rules of the entity on every call. There is no cache, so an edit applies to the next evaluation.
2. One call is one **step** with two phases. **Collect**: rules are evaluated one at a time in ascending **priority**, which derives from the position of the definition and then of the row (ties are broken by creation order). A rule matches when all its conditions hold; a rule with no conditions always matches. No action runs during this phase, and every condition reads the same memoized facts.
3. A matched rule with the *stop here* flag ends the collection: it is collected, later rules are neither evaluated nor reported, and the result names it in `stoppedAtRuleId`. The rules collected before it, and the flagged one, still apply their actions.
4. **Apply**: the actions of the collected rules run in rule order, then by the action's own order, each in its own savepoint.
5. Before applying, the engine drops the actions that a declared exclusion removes (see below).

The run is a single pass: no rule is evaluated twice and no action starts a new evaluation. Rules accumulate: every matching rule acts, unless a stop flag intervenes.

**No condition sees an action of the same step.** A rule that must match on what another rule's action wrote belongs to a *later step*, and a later step is another `evaluate` call, which reads the persisted effects of the first. For example, a consumer can evaluate an identification table, then a business table that sees the supplier the first one associated.

### Excluding actions

Two actions collected in the same step can be incompatible: approving an invoice that another rule holds. The action declaration can list in `excludes` the action codes that exclude it. When any *other* action of one of those codes is collected in the same step, the engine does not run the excluded action and reports it with status `excluded` and error code `ACTION_EXCLUDED`, naming the excluding actions and their rules.

- The decision is taken on the collection, before any action runs: the outcome of the excluding action does not matter (an excluded `APPROVE` stays excluded when the `HOLD` that excludes it fails), and neither does priority.
- `excluded` is not `failed`: the action never ran, nothing was rolled back.
- Mutual exclusion removes both actions.
- **The engine infers no exclusion.** Only what the declaration lists applies; a consumer that declares none gets none. At boot the registrar rejects an entry that names the action itself or a code the entity does not offer (`MOVE_TO_STATE` counts only for an entity with `stateMachines`).

**Failure isolation.** Each action runs in its own savepoint of the evaluation's transaction. A failing action is rolled back alone and reported as failed; the other actions still run. A field, operator or action code that the catalog holds but the running code no longer registers produces an explicit error in the result, never a silent skip.

### The decision record

Every `evaluate` call writes exactly one row of the read-only module `automation/rules-engine-decision`, inside the evaluation's transaction and after the actions are applied. It is written always: the engine does not infer that a consumer wants no record. If the insert fails, the evaluation fails and the consumer's transaction rolls back.

| Column | What it holds |
| --- | --- |
| `entityId`, `itemId` | The entity and the item evaluated. `itemId` is a soft reference, with no foreign key: the engine does not know the consumer's table. |
| `accountId` | The account that caused the evaluation, from `context`. |
| `contentHash` | SHA-256 of a canonical serialization of the active rules loaded for the call. It identifies the content of the table that was used; it is the only table reference until versions exist. |
| `stoppedAtRuleId` | The rule the collection stopped at, if any. No foreign key: the rule may be deleted later. |
| `facts` | Every fact resolved in the step, by field code, including the ones only an action read. A fact that resolved to nothing is stored as `null`; a fact that failed to resolve is absent. |
| `rules` | A snapshot of every evaluated rule, matched or not: its conditions (operands and outcome) and, for a matched rule, its actions (parameters, status, output, error). |

`facts` and `rules` are deliberate frozen snapshots: if an administrator edits the table later, the decision keeps what ran. Rows are never edited or deleted, also when the item is deleted afterwards. The generated API exposes queries only. A consumer reads decisions by `entityId` and `itemId`; it needs no trace of its own.

The `contentHash` covers what drives behavior: rule ids, evaluation order, the stop flag, and each condition and action. It ignores rule names and the ids of conditions and actions, which saving a definition regenerates.

### Moving items through a state machine

An entity that declares `stateMachines` opts into the built-in `MOVE_TO_STATE` action. Each binding names a state `field`, how to read the stored state id and how to write it. The action has one required `OPTIONS` parameter, `stateCode`, whose value is `field:code`, so an entity with two machines can target either. See the [state machine](../state-machine/).

## When it applies

- Administrators need to change conditions and consequences without a release.
- The same decision is made from several attributes of one item (supplier, amount, channel) and the combinations multiply.
- You want every automatic decision to be explainable: the result lists each rule, each condition outcome and each action status, and the engine keeps that explanation with the facts that produced it.

## Trade-offs and limits

- Facts are frozen inside a step. A field an action can change should be resolved from persisted state, using the `options` the engine passes (they carry the run's transaction), not from the in-memory item, which the engine never mutates: that is what a later step reads.
- An irreversible external effect (an e-mail, a call to another system) must not run inside an action: a savepoint cannot undo it and the consumer's transaction may still roll back. Emit it as an event after the transaction commits. Actions that change state stay synchronous.
- Decisions are never purged or archived. A read-only screen in `automation` lists them, filtered by entity and by item, and opens each decision with its facts, the evaluated rules, their conditions and their actions. Its navigation entry requires `automation.rulesEngineDecision.access`, and its data requires `automation.rulesEngineDecision.get`. A consumer can also query decisions by `entityId` and `itemId`.
- There is no chaining inside a step and no second pass: a rule cannot react to an action of the same evaluation.
- The package requires `identity` and installs with `catalyst add automation`.

## Related

- [How-to: Register an entity with the rules engine](../../../guides/backend/register-an-entity-with-the-rules-engine/)
- [Configurable state machine](../state-machine/)
- [Cross-bounded-context ports](../cross-bounded-context-ports/)
