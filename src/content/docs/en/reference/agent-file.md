---
title: The .agent file
description: Every key of the .agent file that declares an AI agent, with its types, comparators, field paths, message template helpers, stored mark and shape hash.
---

For what an agent is, see [AI agents and the agent manager](../../concepts/backend/ai-agents/). For the steps, see [Add an AI agent](../../guides/backend/add-an-ai-agent/).

## Location and generation

`blueprint/<bounded-context>/agents/<agent>.agent`, in YAML.

```bash
catalyst generate back agent --name=<bounded-context>/<agent>   # --force to update an existing file
```

It emits `backend/src/@app/<bounded-context>/agents/<agent>.agent.ts` (input type, output type and definition constant) and exports it from `agents/index.ts`. An invalid file writes nothing and lists every problem. As with a module, an existing file is left alone without `--force`, and with it a hand edit produces an `.origin` file. There is no `generate front agent`.

## Root keys

All five are required, and an unknown key at any level is an error. YAML anchors (`&name`, `*name`) can repeat a shape.

| Key | Value |
| --- | --- |
| `code` | Kebab-case text, equal to the file name |
| `major` | Integer, 1 or more. Raise it when the shape changes. |
| `input` | Map with at least one field |
| `output` | Map with at least one field. Its order is the order in which the model answers. |
| `content` | What version `<major>.0` is seeded with |

A field name is a letter followed by letters, digits or `_`.

## `content`

Every key is required and has no default.

| Key | Value |
| --- | --- |
| `provider` | Name of a provider adapter: `anthropic` or `openai-compatible`. Up to 64 characters. |
| `model` | Model id of that provider. Up to 128 characters. |
| `effort` | `low`, `medium`, `high`, `xhigh` or `max` with `anthropic` (each model supports its own subset); `none` with `openai-compatible` |
| `maxTokens` | Integer, 1 or more |
| `systemPrompt` | Non-empty text |
| `messageTemplate` | Non-empty text, see [Message template](#message-template) |

The generator checks that these are present and that the template fits the input. It does not check the provider, the model or the effort: the agent manager does, when the version is checked and run. Never write credentials or business data in the file.

## Input fields

| `type` | TypeScript | Extra keys |
| --- | --- | --- |
| `text` | `string`, or the union of its `enum` | `enum` |
| `number` | `number` | |
| `boolean` | `boolean` | |
| `date` | `string` (`YYYY-MM-DD`, a day that exists) | |
| `object` | object | `fields` |
| `list` | array | `items` |
| `document` (top level only) | `ToolsAgentDocument` (`mediaType`, `content`, optional `reference`) | |
| `conversation` (top level only) | `ToolsAgentMessage[]` (`role`: `user` or `assistant`, `content`) | |

| Key | Values | Default |
| --- | --- | --- |
| `type` | One of the above | required |
| `required` | `true`, `false` | `true` |
| `nullable` | `true`, `false` | `false` |
| `stored` | `true`, `false`. `false` keeps the value out of every record. | `true` |
| `enum` | Distinct non-empty texts, on `text` only | none |

The items of a list take no `required` and no `stored`. A `conversation` goes to the model as earlier messages, and a `document` is attached to the request. The `anthropic` provider reads PDF, PNG, JPEG, WebP and GIF documents.

## Output fields

Every output field is always answered, so there is no `required`.

| Key | Values | Default |
| --- | --- | --- |
| `type` | `text`, `number`, `integer`, `boolean`, `object` or `list`, or a type array | exactly one of `type` and `anyOf` |
| `anyOf` | Two or more alternatives: scalars, lists of scalars and `'null'` | |
| `nullable` | `true`, `false`. Not together with `anyOf` or a type array. | `false` |
| `enum` | Distinct non-empty texts, on `text` only | none |
| `fields` | Fields of an `object` | |
| `items` | Item of a `list`: a scalar or an object | |
| `description` | Non-empty text that the model receives | none |
| `compare` | See [Comparators](#comparators) | required on every leaf |
| `tolerance` | Number, 0 or more, only with `compare: number` | required with `number` |
| `key` | Scalar fields of the items, only on a list of objects | matched by position |
| `stored` | `true`, `false` | `true` |

The items of a list declare no `compare` and no `stored`; the fields of an object item do.

The three ways to say "or something else" produce different JSON Schema and are one shape:

| Written as | JSON Schema |
| --- | --- |
| `nullable: true` | `anyOf: [<schema>, { type: 'null' }]` |
| `type: [number, 'null']` | `type: ['number', 'null']` (scalars only) |
| `anyOf: [...]` | `anyOf` |

Quote `'null'`. `text` is `string` in JSON Schema, and every object is closed (`additionalProperties: false`) with all its fields required.

## Comparators

A **leaf** is a value compared as a whole: a scalar, a union or a list of scalars. Every leaf declares `compare`. An object and a list of objects declare none: their leaves do.

| `compare` | Applies to | Meaning |
| --- | --- | --- |
| `exact` | every leaf | Same value; a list, the same items in order |
| `number` | `number`, `integer` | Within `tolerance` |
| `date` | `text` | Same day, written year first or day first |
| `text` | `text` | Same text ignoring case and extra spaces |
| `containsAll` | list of scalars | Every expected item is present, in any order |
| `none` | every leaf | Not compared |

Use `none` for free wording: any other comparator would turn every run into a correction.

A list of objects is matched by position, or by `key: [<fields>]` when the order can vary. Keys match by their exact text, whatever the comparator of the key field, so choose a code or an enum.

## Paths

Descriptions, comparators, list keys and fields that are not stored are listed by path: `category`, `header.total`, `matches[].value`. The items of a list are `matches[]`. You meet these paths in the generated definition and in exported versions.

## Message template

A closed subset of Handlebars. Values are written as they are, with no HTML escaping, and a value is never evaluated as a template.

| Allowed | Notes |
| --- | --- |
| `{{field}}`, `{{object.field}}` | Only declared input fields |
| `{{#if x}}`, `{{#unless x}}`, `{{#each list}}` | `each` takes a list. `this`, `../`, block parameters, `@index`, `@first` and `@last` work inside it. |
| `(eq a b)` | Comparison, for `if` and `unless` |
| `{{join list ", "}}` | The separator is optional and defaults to `, ` |
| `{{json value}}` | The value as JSON |

Partials, decorators, other helpers and unknown fields are errors. A `document` or a `conversation`, or an object that holds one, cannot be printed. The same check runs in the generator and when a draft is saved.

## `stored: false`

The value is sent to the model and left out of the run records, the corrections and the test cases. It is not encryption. It covers that path only.

On an **input**, it also means that a reviewed run of that major version cannot become a test case, and that a test case must give starting data instead of that input.

For values that no fixed path can name, the consumer registers `removeSecrets`; see [Add an AI agent](../../guides/backend/add-an-ai-agent/).

## Shape hash

A SHA-256 over the shape of input and output. The backend compares it at boot with the registered one.

| Part of the shape (needs a new `major`) | Not part of the shape |
| --- | --- |
| Field names and types | `description` |
| `required` and `nullable` | `compare`, `tolerance`, `key` |
| Unions and `enum` values | `stored` |
| | `content` |
| | Order of declaration |

`compare`, `tolerance`, `key`, `stored` and the order of the output fields are refreshed at boot for a registered major. `content` and `description` are only used to seed a new one.

## Exported version file

The agent manager exports a version as a file that also ends in `.agent`, named `<code>-<major>.<minor>.agent`. It is not a source file: it holds `code`, `boundedContext`, `version` (quoted, such as `"1.4"`), `shapeHash` and `content`, where `content` has the six keys above plus `descriptions` by path. It has no `input` or `output`. Importing it in another environment creates a draft with that number; it is refused if the version exists, or if the agent, the major version or the shape is unknown there.

## Example

```yaml
code: ticket-triage
major: 1
input:
  subject: { type: text }
  body: { type: text, stored: false }
  openedOn: { type: date }
  attachment: { type: document, required: false }
  labels:
    type: list
    items:
      type: object
      fields:
        code: { type: text }
        hint: { type: text, nullable: true }
output:
  category:
    type: text
    enum: [INCIDENT, QUESTION]
    compare: exact
    description: The kind of ticket
  dueDate: { type: text, nullable: true, compare: date, description: YYYY-MM-DD }
  summary: { type: text, compare: none, stored: false }
  effortHours: { type: [number, 'null'], compare: number, tolerance: 0.5 }
  matches:
    type: list
    description: One entry per label that applies
    key: [code]
    items:
      type: object
      fields:
        code: { type: text, compare: exact }
        value:
          anyOf:
            - { type: text }
            - { type: list, items: { type: text } }
            - { type: 'null' }
          compare: exact
  keywords: { type: list, items: { type: text }, compare: containsAll }
content:
  provider: anthropic
  model: claude-sonnet-5-5
  effort: low
  maxTokens: 2000
  systemPrompt: |
    You triage support tickets. Answer only with the requested JSON.
  messageTemplate: |
    Subject: {{subject}}
    Opened on: {{openedOn}}
    {{body}}
    {{#each labels}}
    - {{code}}{{#if hint}}: {{hint}}{{/if}}
    {{/each}}
```
