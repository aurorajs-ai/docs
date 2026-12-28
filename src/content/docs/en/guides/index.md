---
title: How-to guides
description: Task-oriented recipes for Aurora Catalyst users who already know the basics.
---

How-to guides are **task-oriented**: they assume you already understand the fundamentals and just need to solve a specific problem.

If you are new to Aurora, start with the [tutorials](../tutorials/) instead.

## Backend

- **[Add a cross-BC port](./backend/add-a-cross-bc-port/)** — wire a new cross-bounded-context dependency through `@bridges`.
- **[Add an AI agent](./backend/add-an-ai-agent/)** — declare an agent in a `.agent` file, call it, handle its errors and raise its major version.
- **[Add custom fields to a module](./backend/add-custom-fields-to-a-module/)** — opt a module into runtime custom fields and define the first group and field.
- **[Adopt the state machine in a module](./backend/adopt-the-state-machine/)** — register a machine at boot, enter items at the initial state and move them through the transition port.
- **[Field-schema decorators](./backend/apply-field-schema-decorators/)** — validate payloads and format return values with `@ApplySchema`, `@Format` and `@Sanitize`.
- **[Audit a module](./backend/audit-a-module/)** — declare the `auditing` block on a module or pivot, hide sensitive columns, grant read access and migrate from `hasAuditing`.
- **[Author a report cube](./backend/author-a-report-cube/)** — declare dimensions, measures, joins and a curated report, and register it.
- **[Monitor an HTTP integration](./backend/monitor-an-http-integration/)** — declare an integration, create its monitored client, group calls under a business key and read the record.
- **[Carry the request context into background work](./backend/carry-the-request-context-into-background-work/)** — open or inherit the context in workers, producers, schedulers, crons and sockets, and read it from any layer.
- **[Configure account security](./backend/configure-account-security/)** — set up password reset and TOTP two-factor authentication for a deployment.
- **[Declare a bounded context's queues](./backend/declare-bc-queues/)** — declare the BullMQ queues a BC owns with `QueueDeclarationModule.forFeature`.
- **[Exclude CLI-generated APIs from a module](./backend/exclude-generated-apis/)** — skip operations or files when regenerating a module.
- **[Upgrade to the browser session](./backend/upgrade-to-the-browser-session/)** — move an installed project to the version where the web application holds no token.
- **[Manage schema migrations with drizzle-kit](./backend/manage-schema-migrations/)** — edit the YAML, generate the migration, review and apply it.
- **[Compose a QueryStatement](./backend/query-with-querystatement/)** — build `where`, `relations` and `order` clauses and load relations safely.
- **[Register an entity with the rules engine](./backend/register-an-entity-with-the-rules-engine/)** — declare fields and actions at boot and evaluate an item against administrator-authored rules.
- **[Register handlers by key](./backend/register-and-resolve-handlers/)** — dispatch to every handler registered for a runtime key.
- **[Scope a module by tenant](./backend/scope-a-module-by-tenant/)** — declare `hasTenant`, choose traversable relations and verify isolation.

## Frontend

- **[Add typed filters to a list](./frontend/add-typed-filters-to-a-list/)** — how a column gets its filter from the YAML type, and how to wire a hand-written list.
- **[Configure a frontend module](./frontend/configure-a-frontend-module/)** — pick the detail shell, choose widgets, lay out the form and regenerate.
- **[Enable the assistant on a module](./frontend/enable-the-assistant-on-a-module/)** — let the help assistant fill a module's creation form.
- **[Enable voice in the assistant](./frontend/enable-voice-in-the-assistant/)** — turn on listening modes and choose the ElevenLabs or the local speech profile.
- **[Implement a grid-elements-manager widget](./frontend/implement-grid-elements-manager/)** — embed a child module's CRUD inside its parent's detail page.
- **[Manage theme palettes](./frontend/manage-theme-palettes/)** — use the palette selector and add a palette from a tweakcn export.
- **[Publish a screen context to the assistant](./frontend/publish-screen-context-to-the-assistant/)** — let the assistant answer about the record open on a hand-written screen.
- **[Upgrade to the TanStack Table 9 facade](./frontend/upgrade-the-table-engine/)** — regenerate the modules and move hand-written TanStack imports to the `@aurora` names.
- **[Wire a hand-written list to the URL working state](./frontend/wire-a-list-to-the-url-working-state/)** — give a hand-written table a `tableId` and keep its search, sort, page and filters in the URL.
- **[Write a manual chapter](./frontend/write-a-manual-chapter/)** — create a screen's chapter, mark its processes, add a tour and compile the manual.

## Mobile

- **[Add a process to the mobile application](./mobile/add-a-mobile-process/)** — descriptor, routes, pages, data access and permissions of a guided process.
- **[Create a project with the mobile application](./mobile/create-a-project-with-the-mobile-application/)** — identifier, name, `catalyst new --mobile` and the first native build.
- **[Run and configure the mobile application](./mobile/run-and-configure-the-mobile-application/)** — OAuth application, allowed origins, browser, Android, iOS and the look.

## Workflow

- **[Deploy a project to Coolify](./workflow/deploy-to-coolify/)** — from `catalyst new` to a frontend and backend running on a Coolify server.
- **[Install and upgrade packages](./workflow/install-and-upgrade-packages/)** — `catalyst add` and `catalyst upgrade`, conflicts, migrations and the vendor branch.
- **[Maintain the business-rules catalog](./workflow/maintain-business-rules/)** — the three authoring workflows, the commands and the pre-commit hook.
- **[Maintain the process catalog](./workflow/maintain-processes/)** — bootstrap, edit and validate `processes.yaml` and its manual markers.
- **[Record a project decision](./workflow/record-a-project-decision/)** — propose, accept and replace an agreement that guides more than one task.
- **[Onboard a developer](./workflow/onboard-developer/)** — roster entry, SOPS key, local environment, dispatcher daemon and a first task, for a new or an existing project.
