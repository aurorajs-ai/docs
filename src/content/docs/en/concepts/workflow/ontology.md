---
title: "Ontology: objects, rules, actions and processes"
description: How the four artifacts of a bounded context (the data model, the business rules, the guided actions and the processes) together describe an application in business terms, which question each one answers, and where their limits are today.
---

## Why it exists

Each bounded context is described by four artifacts. Each one has its own page, and each page explains its artifact in isolation. None of them explains how they fit together.

Together they form an **ontology**: a shared vocabulary that describes the application in business terms (which objects exist, what must always hold, what the user can do, and to what end). A person new to a bounded context, or an agent working in it, understands the application by reading these four pieces, without starting from the code.

## How it works

### Four layers

```
PROCESS   intent: a goal and the order that leads to it
   | orders
ACTION    what the user does: open a screen or create a record
   | governed by
RULE      what must always hold, and why
   | about
OBJECT    the data and its relations
```

Each layer uses the one below it:

- A rule is about an object. Its "Trigger en" field names the object and the operation that trigger it, for example "`equipment` (creation and update)".
- An action takes the user to the screen of an object.
- A process orders the screens the user goes through towards a goal, and cites the rules that constrain it.

### One artifact per question

| Layer | Question | Artifact | Read by |
| --- | --- | --- | --- |
| Object | Which data exists and how is it related? | `blueprint/<bc>/<module>.module.yaml` | The CLI, when it generates code |
| Rule | What must always hold, and why? | `blueprint/<bc>/business-rules/<aggregate>.md` | The people and agents that change the code |
| Action | What can the user do, and on which screen? | `blueprint/<bc>/actions.yaml` | The assistant and the command palette, at runtime |
| Process | Which goal does the user work towards, and in what order? | `blueprint/<bc>/processes.yaml` | The manual build |

Only the actions are read at runtime. The assistant receives them compiled into the manual index and offers only the ones the user is allowed to open. The other three artifacts are read when code is generated, when the manual is compiled, or when the code changes.

### Where a rule attaches

A rule attaches mostly to what the user does, because its "Trigger en" names an operation on an object. A process receives those rules through its steps.

A process cites a rule in `rules:` when the rule constrains the path it describes. The clearest case is a rule that spans several steps. For example, the running totals of a lot and of its campaign that must stay consistent across the whole production record, not on a single screen.

A process cites rules by id. A rule never cites a process.

### Classifying a sentence

When a sentence of a requirement has no obvious home, its shape decides:

| The sentence… | Goes to |
| --- | --- |
| names data or a relation ("an invoice has lines") | The object |
| starts with "if", "cannot", "only when" or "at most" | A rule |
| takes the user to do something ("create a tax") | An action |
| names a business state reached ("a supplier is registered") | A process |

## Trade-offs and limits

- **Objects have no business names.** The module YAML carries technical descriptions in English. A business user does not read them, and objects and fields have no per-language labels.
- **An action takes the user somewhere; it does not execute.** It opens a screen, can open the creation form with fixed-option fields already selected, and can start a guided tour. It never saves: the user always confirms.
- **A process step names a screen, not an action.** The step `fiscal.tax` and the action with `route: /fiscal/tax` point at the same screen with two identifiers. The step does not say whether the user creates or opens either.
- **Rules are prose.** The validator checks their structure, and the semantic audit looks for contradictions between pairs of rules. No formal check proves that two rules do not collide.
- **The model is not available at runtime.** Neither the module YAML nor the rule catalog is loaded into the application. The assistant knows the application through the manual and the actions, not through the data model.

## Related

- [Module YAML reference](../../../reference/module-yaml/)
- [Business rules system](../business-rules-overview/)
- [Anatomy of a business rule](../business-rule-anatomy/)
- [Guided actions and assisted forms](../../frontend/guided-actions/)
- [Process catalog](../process-catalog/)
- [The in-app user manual](../../frontend/in-app-user-manual/)
