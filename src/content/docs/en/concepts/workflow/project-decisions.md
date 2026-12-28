---
title: Project decisions
description: How a Catalyst project records an agreement that guides more than one task, how the assistant uses it before asking you, and how a decision differs from a business rule and a harness rule.
---

## Why this exists

A team agrees something while it prepares a task: amounts are stored in the currency of the document, because suppliers claim in it. Two weeks later another task needs the same answer. If the agreement stayed in a conversation, the assistant asks again, and it may get a different answer from another person.

A **project decision** is that agreement, written once with its reason. The assistant reads the accepted decisions before it asks you anything about a task, so what the team already settled is not discussed again.

## How it works

**Where it lives.** Each decision is a file under `.backlog/decisions/`, managed with the `backlog` command. It has a title, a context that holds the reason, the decision itself and a status.

**Reading.** Before it asks you about a task, the assistant reads the titles of all the accepted decisions, opens the related ones, applies them and tells you which one it applied. It chooses by meaning, not by matching words, so a decision about «currency» also serves a request about «money». When it creates a task, it links the decisions that apply, and whoever works the task reads them before designing.

**Accepting.** When one of your answers would guide other tasks, the assistant proposes to record it as a decision. The decision becomes accepted only after you say yes to it. A proposed decision settles nothing: the assistant still asks. A worker, the session that the dispatcher runs without a person, never creates one. It can only suggest a title in its question.

**Sharing.** The board synchronization commits and pushes the decisions with the tasks, so the other clones receive them on their next pass.

## Decision, business rule or harness rule

| | Project decision | Business rule | Harness rule |
| --- | --- | --- | --- |
| **Answers** | What did we agree, and why? | What does the system always do for the business? | How is the code of this project built? |
| **When** | Before building | After: the code already does it | While writing any code |
| **Example** | «Amounts are stored in the currency of the document, because suppliers claim in it» | «An invoice in another currency keeps the original amount and the exchange rate applied» | «Code between bounded contexts lives in `@bridges/`» |
| **How it changes** | A person accepts it or replaces it with another | It is derogated and a new one is created | The same, in a change of its own |
| **Where it lives** | `.backlog/decisions/` | `blueprint/<bc>/business-rules/` | `blueprint/harness-rules/` and `blueprint/<bc>/harness-rules/` |

To choose, answer in this order:

1. Does it affect one task only? It is a question of that task, with its answer.
2. Does the code already do it, and would a person of the business recognize it? It is a business rule.
3. Does it limit how code is written, whatever the feature? It is a harness rule.
4. Is it an agreement, with its reason, that guides future work? It is a decision.

One agreement can give a decision first and a rule later. The decision keeps the reason. Once the code meets it, the business rule keeps the invariant and its cases, and names the decision in its `Origen` field instead of copying it.

## When it applies

- You answer something that the next task would ask again.
- The assistant tells you that it applied a decision, or that your request contradicts one.
- You want to know why a business rule exists and its `Origen` names a decision.

## Trade-offs and limits

- **An accepted decision does not change a rule.** If it contradicts an active business rule, the rule stays in force until the task that applies the decision in the code replaces it. A harness rule is derogated first, in an architectural change of its own.
- **Reading the decisions is an instruction to the assistant.** No check in the code enforces it.
- **The title is what gets read first.** A title that does not state the whole agreement can be missed.
- **Two clones can create the same id** if each records a decision before it receives the other's.

## Related

- [How-to: Record a project decision](../../../guides/workflow/record-a-project-decision/)
- [Business rules system](../business-rules-overview/)
- [The four governance artifacts](../governance-artifacts/)
- [The board for several developers](../multi-developer-board/)
