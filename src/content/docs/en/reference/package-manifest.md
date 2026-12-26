---
title: Package manifest reference
description: Every key of blueprint/packages/<package>.yaml, its validation rules, a complete example and the catalog of packages that catalyst add installs.
---

For why packages work this way, see [Installable packages and scaffold upgrades](../../concepts/workflow/installable-packages/). For the steps, see [Install and upgrade packages](../../guides/workflow/install-and-upgrade-packages/).

## Location and rules

A package has exactly one hand-written manifest at `blueprint/packages/<package>.yaml` in the source monorepo. `blueprint/packages/` is not a bounded context. The manifest declares data only: it accepts no hooks, scripts or code, and a field outside this reference, an unknown package in `requires`, or a dependency without an exact version fails validation with a message that names the manifest and the field.

## Top-level keys

| Key | Type | Description |
| --- | --- | --- |
| `name` | string | Package name, the one you pass to `catalyst add`. |
| `label` | string | Human-readable name. |
| `kind` | `framework` \| `framework-solution` | Mandatory, never defaulted. `framework` ships in the public CLI; `framework-solution` ships from its own git repository. A manifest without `kind` fails validation. A `framework` manifest cannot require a `framework-solution`. |
| `repository` | string | Git URL of the package's repository. Mandatory for `framework-solution`, rejected on `framework`. |
| `requires` | list of strings | Packages installed together with this one. Names only, never version ranges. Resolved transitively. |
| `env` | map | `.env` keys the package needs, applied after the merge. A string is a development default, written when the key is absent. `null` marks a required key with no valid default: the CLI never writes it and reports it when missing. |
| `backend` | map | The backend half. A half with no `paths` is not installed. |
| `frontend` | map | The frontend half. |

## Keys of `backend`

| Key | Description |
| --- | --- |
| `paths` | Copy paths relative to `backend/`. |
| `dependencies` | npm dependencies, each pinned to an exact version. Declare only what the scaffold `package.json` does not already ship. |
| `modules` | Bounded contexts whose `<Pascal(bc)>Module` the application module imports. |
| `aggregates` | Per bounded context, its modules, each a plain name or `{ name, customFields: true }`. The aggregate name is `Pascal(bc) + Pascal(module)`. |
| `relations` | Per owning schema key, per relation label: `{ one, from, to }`, `{ many, from, to }` (joined on a column of the target) or `{ many, from, to, through: { table, from, to } }` (through a pivot table). Never a code expression. |
| `bridges.imports` | Bounded contexts whose modules the bridges module imports. |
| `bridges.providers` | Each `{ name, token: { name, from }, adapter?: { name, from } }`. `name` is the stem of `src/@bridges/providers/<name>.bridge.ts`. |
| `queues` | File stems under `src/@config/bullmq/` that the queue barrel exports. |

Validation fails, naming the manifest and the field, when a bounded context in `modules` or `aggregates` is not owned by the package, a `relations` key is not the schema key of a declared aggregate, a bounded context in `bridges.imports` is owned neither by the package nor by its transitive `requires`, a provider or queue file is not among the `paths`, or an `adapter.from` or `token.from` ends in the wrong barrel.

## Keys of `frontend`

| Key | Description |
| --- | --- |
| `paths` | Copy paths relative to `frontend/`. |
| `dependencies` | npm dependencies, pinned to exact versions. |
| `routes` | Bounded contexts whose lazy route the admin routes register. |
| `navigation` | Per sidebar section, `navMain` or `projects`, the bounded contexts whose navigation that section spreads. Each must also be in `routes`. |
| `widgets` | Bounded contexts whose `<camel(bc)>WidgetProviders` the widget providers aggregate. |
| `bindings` | Port bindings, each `{ token: { name, from }, adapter: { name, from } }`. The `token.from` must start with `@aurora`. Two manifests of one set cannot bind the same token. |

A bounded context in `routes`, `navigation` or `widgets` must have its `src/app/domains/admin/apps/<bc>` among the frontend `paths`.

## Ownership of paths

A manifest declares copy paths only inside the bounded contexts it owns, or inside shared zones such as `@config` and `assets`. A package owns the bounded contexts named by its `@api/<bc>` and `@app/<bc>` paths, and a bounded context is owned by at most one manifest. A path inside another bounded context's subtree is rejected.

## Example

```yaml
# blueprint/packages/queue-manager.yaml
name: queue-manager
label: Queue Manager
backend:
  modules: [queue-manager]
  aggregates:
    queue-manager: [queue-load-snapshot]
  queues: [queue-manager-queue.constants]
  paths:
    - src/@api/queue-manager
    - src/@app/queue-manager
    - src/@config/bullmq/queue-manager-queue.constants.ts
    - test/acceptance/queue-manager
  dependencies:
    '@nestjs/bullmq': 12.0.0
    bullmq: 6.5.1
    '@bull-board/api': 9.9.0
    ioredis: 5.10.1
frontend:
  routes: [queue-manager]
  navigation: { navMain: [queue-manager] }
  widgets: [queue-manager]
  paths:
    - src/app/domains/admin/apps/queue-manager
    - public/i18n/queue-manager
```

## The lockfile

`aurora.lock.yaml` in the project root has two required keys, `cliVersion` (the CLI version that rendered the tip of `aurora/scaffold`) and `packages` (the installed packages, deduplicated and sorted), and two optional keys: `mobile` (the [mobile application](../../concepts/mobile/mobile-application/) of the project) and `pipeline` (the deploy pipeline set the project installed, as `<ci-platform>/<hosting-platform>`, for example `github/coolify`). Any other key is an error. Each entry of `packages` is either a plain name (a `framework` package the CLI ships) or an object `{ name, source }` (a `framework-solution`, with `source` the URL of its repository):

```yaml
cliVersion: 3.2.0
packages:
  - identity
  - name: business-partner-portal
    source: <repository-url>
pipeline: github/coolify
mobile:
  id: com.aurora.orion
  name: Orion
```

`pipeline` is absent when the project has no pipeline set, and the CLI never infers it from the files in the project. `catalyst pipeline` writes it; `catalyst add` and `catalyst upgrade` render the declared set's files. A value that is not two non-empty segments separated by a slash is an error.

`mobile` is present only when the project was created with `catalyst new --mobile`. Both of its keys are required:

- `id`: the Android application id and the iOS bundle identifier. Two or more segments separated by dots; each one starts with a letter and holds only letters and digits.
- `name`: the name the device shows, on one line.

`catalyst add`, `catalyst upgrade` and `catalyst pipeline` render `mobile/` with these values. Without the field they render no mobile file, and the CLI never infers it from the files in the project.

`catalyst add <package> --from <repository-url>` writes the object form. `catalyst add` and `catalyst upgrade` fetch every `source` entry at the tag equal to the CLI version. For each one, the render also writes its manifest to `blueprint/packages/<package>.yaml` of the project: never edit it.

## Package catalog

Every package is `framework` and ships in the CLI, except `business-partner-portal`, which is a `framework-solution`: install it with `catalyst add business-partner-portal --from <repository-url>`.

| Package | Label | Kind | Requires |
| --- | --- | --- | --- |
| `automation` | Automation | `framework` | `identity` |
| `business-partner-portal` | Business Partner Portal | `framework-solution` | `identity`, `queue-manager`, `common`, `storage-account`, `automation`, `fiscal`, `sap-integration` |
| `common` | Common | `framework` | `identity` |
| `dashboard` | Dashboard | `framework` | `identity` |
| `fiscal` | Fiscal | `framework` | `identity`, `common` |
| `hub` | Hub | `framework` | `identity` |
| `identity` | Identity (IAM + OAuth) | `framework` | `tools` |
| `queue-manager` | Queue Manager | `framework` | none |
| `reporting` | Reporting | `framework` | `identity` |
| `sap-integration` | SAP Integration | `framework` | `identity`, `queue-manager` |
| `storage-account` | Storage Account | `framework` | `identity` |
| `tools` | Tools | `framework` | none |

## Environment variables written by a package

The `env` key of a manifest writes each variable to `backend/.env` on `catalyst add`, only when the key is absent. This table lists variables whose behavior is described in this site; the `identity` mailer settings are in [Configure account security](../../guides/backend/configure-account-security/).

| Package | Variable | Default | Effect |
| --- | --- | --- | --- |
| `identity` | `OAUTH_STRATEGY` | `local-provider` | Who issues the tokens: see [Authentication strategies](../../concepts/backend/authentication-strategies/). |
| `identity` | `OAUTH_APPLICATION_CODE` | `aurora` | Code with which the backend identifies itself at the issuer. |
| `identity` | `OAUTH_APPLICATION_SECRET` | none (`null`) | Secret of that application. In `local-provider` mode the boot fails without it. |
| `identity` | `APP_CORS_ORIGIN` | none (`null`) | Origins, separated by commas, that may sign in and use the [browser session](../../concepts/backend/browser-session/). |
| `tools` | `AUDITING_DATA_CHANGE_ENABLED` | `'true'` | Global switch of [data-change auditing](../../concepts/backend/data-change-auditing/), read once at boot. `false` writes no audit record from any repository and logs one line at boot. Any value other than `true` or `false` fails the boot. It changes no `auditing` declaration and the retention purge keeps running. Auditing can only be switched off with access to the server: there is no runtime setting. |
| `tools` | `AUDITING_HTTP_COMMUNICATION_ENABLED` | `'true'` | Global switch of [HTTP communication monitoring](../../concepts/backend/http-communication-monitoring/), read once at boot. Absent or `true` records the calls of declared integrations. `false` binds a monitor that makes the real call and records nothing, and logs one warning at boot. Any other value aborts the boot, naming the variable. It does not affect `AUDITING_DATA_CHANGE_ENABLED` and the retention purge keeps running. |
| `tools` | `ANTHROPIC_API_KEY` | none (`null`) | Credential of the `anthropic` provider of [AI agents](../../concepts/backend/ai-agents/), read on each call. Without it the application boots, the agents that use the provider show `ERROR` and their calls fail. |
| `tools` | `TOOLS_ASSISTANT_LOCAL_MODEL_URL` | none (`null`) | URL of the server of the `openai-compatible` provider, used by every agent whose version names it. Read on each call. |

:::caution[Renamed auditing variables]
`AUDITING_ENABLED` is now `AUDITING_DATA_CHANGE_ENABLED`, and `HTTP_MONITORING_ENABLED` is now `AUDITING_HTTP_COMMUNICATION_ENABLED`. The backend does not read the old names, so an old key with `false` has no effect: its log records again, with no error. Rename both keys, with their value, in the `.env` of every environment, in the same deployment as the new version. In the local `.env`, rename them before `catalyst upgrade`, which writes a missing key with its default value.
:::

## Related

- [Concept: Installable packages and scaffold upgrades](../../concepts/workflow/installable-packages/)
- [How-to: Install and upgrade packages](../../guides/workflow/install-and-upgrade-packages/)
