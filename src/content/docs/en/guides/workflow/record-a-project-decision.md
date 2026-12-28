---
title: Record a project decision
description: Turn an answer or an agreement into a project decision, accept it, and replace it when the agreement changes.
---

## Goal

Leave an agreement recorded and accepted, so that the assistant applies it to the next tasks without asking you again.

## Before you start

- You know that a decision is what you need, and not a business rule or a harness rule. See [Project decisions](../../../concepts/workflow/project-decisions/).
- You are in the main checkout. A decision written in a worktree stays in that branch.

In a session you can ask the assistant to do these steps. It proposes the decision and waits for your yes. The commands below do the same by hand.

## Steps

1. **Read what is already accepted.** The list with `--json` shows every decision; the plain list stops at 50.

   ```bash
   backlog decision list -s accepted --json
   ```

2. **Propose the decision.** Write the whole agreement in the title, in one sentence, and the reason in the context.

   ```bash
   backlog decision create "Amounts are stored in the currency of the document" \
     --context "Suppliers claim in the currency of their document" \
     --decision "Store the amount and its currency as they appear in the document" \
     -s proposed
   ```

   If the agreement is the answer to a question of a task, promote that answer instead, by the number of its question. The decision stays linked to the answer. Then add the reason, because the context starts empty:

   ```bash
   backlog task promote-answer T-42 1 --title "Amounts are stored in the currency of the document"
   backlog decision edit decision-7 --context "Suppliers claim in the currency of their document"
   ```

3. **Accept it.** Use the id that the previous command printed.

   ```bash
   backlog decision accept decision-7
   ```

4. **Replace it when the agreement changes.** Do not rewrite an accepted decision: the tasks that link it would lose the agreement they followed. This command creates the new one and marks the old one as superseded.

   ```bash
   backlog decision supersede decision-7 "Amounts are stored in euros" \
     --context "Accounting closes the month in one currency" \
     --decision "Convert every amount to euros when the document is saved"
   ```

## Verify it worked

- `backlog decision list -s accepted --json` shows the title of the decision.
- After the next pass of the dispatcher, the same command shows it in the clone of a teammate.

## Troubleshooting

- **The assistant asks something already decided.** Check that the decision is accepted, not proposed, and that its title states the whole agreement.
- **The decision contradicts a business rule.** Accepting it does not change the rule. Replace the rule in the task that applies the decision in the code. See [Maintain the business rules catalog](../maintain-business-rules/).

## Related

- [Concept: Project decisions](../../../concepts/workflow/project-decisions/)
- [Concept: The board for several developers](../../../concepts/workflow/multi-developer-board/)
