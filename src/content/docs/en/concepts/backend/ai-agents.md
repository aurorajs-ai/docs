---
title: AI agents and the agent manager
description: Why an AI agent is a versioned thing in Aurora, what is declared in code and what is edited in the application, how a version gets to run, and what the platform records.
---

## Why this exists

A call to a language model looks like any other function until someone wants to change it. The prompt, the model and the effort level decide the quality of the answer, and they are tuned by trial, often by someone who does not deploy. If they live in code, each attempt costs a release, two attempts cannot be compared with a shared method, and nobody can say which prompt produced a given answer.

In Aurora an **agent** is one call to a model with a typed input and a structured answer: for example, an agent that reads a support ticket and returns its category, its due date and a one-line summary. The agent manager, part of the `tools` bounded context, keeps its versions, decides which one runs and records each call. The code that needs the answer asks for the agent through a **port** (an interface the framework provides) and never calls a provider SDK.

## How it works

### One agent per job

The active version, the output shape, the monthly limit, the test cases and the use figures all belong to the agent. So a variant of a job that asks for a different output gets its own agent. An optional part inside one output schema makes every call carry it, and a provider rejects a schema that grows too large.

An agent is a single call. Tool use, several steps and agents that call other agents are not supported.

### Shape in the file, content in the application

An agent is born in a [`.agent` file](../../../reference/agent-file/) in the repository. That file holds two different things:

| | What it is | Who changes it |
| --- | --- | --- |
| **Shape** | Input and output fields, their types and enum values | A developer, in the file |
| **Content** | System prompt, message template, provider, model, effort, maximum tokens, output field descriptions | A person in the application, as new versions |

The split follows what code depends on. The shape is what the consumer compiles against, so it changes with the code. The content can change without the consumer noticing, so it changes without a deploy. The file also carries content, but only to **seed** (give the initial value to) the first version of a shape: editing it later changes nothing in an installation that already registered that shape.

The file also declares how each output field is compared, and which fields are never stored. Neither is part of the shape, and both are refreshed at the next boot.

### Major and minor versions

A version number reads `<major>.<minor>`.

- A **major version** is one input and output shape. The file declares its number. If the code declares a different shape for a number that is already registered, the backend does not boot, and the error names the number to declare.
- A **minor version** is one content for that shape. You create it in the agent manager from any version of the same major.

A new major version is seeded from the file and is active at once, with no battery. Its content does not come from the versions of the previous major.

### Draft, active, retired

A minor version is `DRAFT`, `ACTIVE` or `RETIRED`, and each major version has at most one active one. Only a draft can be edited or deleted. Activating a version retires the previous one in the same operation, and activating a retired version again is a rollback. Each activation leaves a record that cannot be edited: who, when, which version was active before, the battery behind it and the reason.

**Retired only means that the version is no longer the active one.** It stays in the database, it cannot be edited or deleted, and a consumer that **pins** it (asks for that exact minor version from code) keeps running it. No screen shows which versions are pinned in code, so retiring a version does not tell you that nobody uses it.

### What runs

On each call the runner reads the active version of the major version that the code expects, so an activation applies to the next call. A consumer that pins a minor version gets that one, active or retired, never a draft. A deferred call (submitted now, collected later) is collected with the version that started it.

### The battery and the reason to activate

A **battery** runs every test case of the major version with a candidate version and with the active one, over the same prepared input, and compares the answers field by field with the comparator that each field declares. A case can be repeated 3 or 5 times to absorb the variation of a model; the majority counts. The result shows the hits of each version per field, so a candidate that is better in total and worse in one field is visible.

The battery does not block an activation. What it decides is whether you must write a reason. You activate without one only when the last completed battery of that version against the current active one, started after the version last changed, compared at least one case, had no error, and no field lost more cases than the agent's **threshold** (a number of cases, not a percentage). Otherwise the activation is accepted with a written reason. In every case the provider check of the version must pass.

A battery calls the provider and costs money. It writes no business data.

### Corrections that become cases

The answer of a model is often reviewed by a person before it counts. When the consumer sends back the values the person accepted, the agent manager compares them with the answer and keeps one pending difference per field. A difference does not enter the battery by itself, because a changed value may be a business decision and not a mistake. A person marks each one as an **agent error** or discards it. When none is pending and at least one is an error, the run becomes one test case, without the discarded fields.

Cases also come from a file, from code and, for the help assistant (`tools/assistant`), from a stored conversation turn.

### The state of an agent

Each major version shows whether its active version is `READY` or in `ERROR`, with the cause: a missing environment variable, a rejected credential, a model that does not exist or lacks something the agent needs. It also shows the retirement date of the model when the provider reports it. The state is checked after each boot, after each activation and on request, without generating an answer, and it is updated by the calls of the active version.

The state is information for people. No code reads it to decide whether to run, and a missing credential does not stop the boot.

### The monthly limit

An agent can have a monthly token limit, changed in the application with no new version. It adds the input and output tokens of all the runs of the agent in the calendar month (UTC), whatever their version. Once reached, new calls fail before the provider is called and leave no run. A limit of 0 refuses everything, and no value means no limit. Calls that run at the same time can end above it. Collecting a deferred answer is never refused, and batteries neither count nor are stopped.

### What is stored, and what never is

Each call that reaches a provider leaves a **run**: version, model that answered, input, answer, tokens, duration and error. Runs, corrections, cases and battery results hold business data, so each has its own read permission.

These are never written:

- A field marked `stored: false`. It is meant for private data, such as a question, a conversation or what is on screen. It neither encrypts the value nor keeps it from the provider: the value is sent to the model and left out of the record. It covers that field only, so the same text repeated by the model in its answer is stored unless that output field is marked too.
- The content of a document. A run keeps its media type and the reference that the consumer gave.
- The values that a consumer's `removeSecrets` function removes. This is a different mechanism from `stored`: a function, not a mark, for values that no fixed field path can name, such as encrypted custom field values inside a list of name and value pairs. It applies to answers, not to inputs.
- Provider credentials, which are environment variables of the installation.

## When it applies

- A feature needs a model to read, classify, extract, summarize or answer something. A rule or a calculation that code can express needs no agent.
- The boot fails saying that the shape of a major version changed.
- A call fails with `MONTHLY_LIMIT_REACHED`, or an agent shows `ERROR`.
- You activate a version and are asked for a reason.

## Trade-offs and limits

- **Two places to look.** The prompt that runs is in the database, not in the repository. A version travels between environments as an exported file, which carries content and never shape.
- **A major version starts from zero.** It has no test cases, and pending deferred calls and runs of the previous major can no longer be collected or corrected with the new definition.
- **A pin is invisible in the application.** It is also a number of one installation's database, so the pinned version must exist and be active or retired in every installation that runs the code.
- **A battery does not prove everything.** It measures the fields that are compared, on the cases you have. A field with `compare: none`, such as free wording, is not judged.
- **Batteries run inside the backend process**, one at a time, so that no queue is required. After a restart, unfinished batteries show as failed and do not resume.
- **Runs are not purged on a schedule.** A consumer erases the content of the runs that read a document when it deletes that document.
- **Two providers ship.** `anthropic` supports documents, streaming and deferred calls. `openai-compatible` (a server that speaks the OpenAI API) supports text and streaming only.

## Related

- [How-to: Add an AI agent](../../../guides/backend/add-an-ai-agent/)
- [Reference: The `.agent` file](../../../reference/agent-file/)
- [HTTP communication monitoring](../http-communication-monitoring/): the calls to the providers are recorded at the `METADATA` level.
