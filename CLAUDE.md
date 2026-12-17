# Aurora Catalyst Docs

Documentation site for the Aurora Catalyst ecosystem: the `catalyst` CLI code generator (now `packages/cli` inside the `aurora-catalyst` monorepo, since the standalone `aurora-catalyst-cli` repo was consolidated and frozen) and the `aurora-catalyst` Angular + NestJS framework it scaffolds.

## Architecture

- **Site builder**: Astro + Starlight (`astro.config.mjs`)
- **Package manager**: pnpm (≥ 9)
- **Node**: ≥ 20
- **Languages**: English (default) + Español (default)
- **Hosting**: GitHub Pages, deployed by `.github/workflows/deploy.yml`

## Content organization — Diátaxis

All `.md` / `.mdx` under `src/content/docs/en/` (English) and `src/content/docs/es/` (Spanish) fall into exactly one of four categories:

| Folder       | Purpose                                             | Example                                                      |
| ------------ | --------------------------------------------------- | ------------------------------------------------------------ |
| `tutorials/` | Learning-oriented. Step-by-step for newcomers.      | "Your first bounded context in 15 minutes"                   |
| `guides/`    | Task-oriented. Recipes for competent users.         | "Add a preservation region to a form template"               |
| `reference/` | Information-oriented. Exhaustive, consultable fast. | CLI command list, API, YAML schema                           |
| `concepts/`  | Understanding-oriented. The _why_.                  | "Why deterministic codegen", "How preservation regions work" |

## Human-curated vs auto-generated

- **Human-curated** (edited in this repo): `tutorials/`, `guides/`, `concepts/`, and any hand-written files under `reference/` (e.g. YAML schema).
- **Script-generated** (overwritten on every import, pure deterministic): `reference/cli-commands/`. Refresh with `pnpm sync`.

All generated directories are **committed to the repo** so the GitHub Pages build has everything it needs. CI has no access to the sibling repos; the deploy workflow trusts whatever is committed.

**Before committing any change that should reach production**:
- If you touched the CLI or the framework source, run `pnpm sync` locally to refresh `reference/cli-commands/`.
- Otherwise the site in production will lag behind your local.

## Cross-repo workflow

This repo **consumes** information from sibling Aurora repos but **never** modifies them. The inverse is true too: the source repos do not know this repo exists.

`aurora-catalyst-cli` (the standalone CLI repo) was consolidated into the `aurora-catalyst` monorepo as `packages/cli` (archived change `2026-08-03-consolidate-cli-into-monorepo`) and is now **frozen** — historical only, never sync from it again. The single `cli` source in `scripts/lib/sources.ts` resolves to `aurora-catalyst` and reads its CLI-specific build outputs from the `packages/cli/` subdirectory:

```
aurora-catalyst (source of truth)                    aurora-catalyst-docs (you are here)
└── packages/cli/docs/ (oclif readme output)   ─────►  reference/cli-commands/   (slug: cli)
                                               ◄────── scripts/import-from-sources.ts  (deterministic)
```

To update docs from a freshly-archived change:

```bash
# 1. Make sure the source repo (aurora-catalyst) is at the commit you want to document.
# 2. Optionally invoke catalyst-docs-from-spec if concept / guide pages need rewriting.
# 3. Refresh the deterministic reference (CLI commands) if relevant:
pnpm sync
```

`pnpm sync` looks for the source repo in the sibling folder `../aurora-catalyst`. If your checkout has another folder name, declare its path: `CATALYST_REPO_PATH=../catalyst pnpm sync`.

## Rules

- **IMPORTANT**: When completing a workflow, provide a summary table with two columns: Skills Used and Role Performed.
- Never use `cat`/`grep`/`find`/`sed`/`ls`. Use `bat`/`rg`/`fd`/`sd`/`eza` instead.
- When asking the user a question, STOP and wait for response. Never assume.
- Never agree with user claims without verification. Say "dejame verificar" and check code/docs first.
- If the user is wrong, explain WHY with evidence. If you were wrong, acknowledge with proof.
- Always propose alternatives with tradeoffs when relevant.
- Every page under `src/content/docs/en/` MUST have a counterpart at the same path under `src/content/docs/es/` — and vice versa. Both locales ship in the same PR.
- Spanish content is written in neutral / international Spanish using tuteo ("tú", "aquí", "empieza"), not translated literally.
- Never edit files under `reference/cli-commands/` — those are overwritten by `pnpm sync`.
- Run `pnpm sync` before committing any change that should reach production docs for the CLI reference. CI has no access to sibling repos and trusts what is committed.
- Never create categories outside Diátaxis (tutorials / guides / reference / concepts). If something does not fit, raise it with the user before creating the directory.
- Docs URLs are contracts. Do not rename or delete existing pages without explicit user confirmation.

## Common Commands

| Task                              | Command                                       |
| --------------------------------- | --------------------------------------------- |
| Dev server                        | `pnpm dev`                                    |
| Build (with link check)           | `pnpm build`                                  |
| Preview build                     | `pnpm preview`                                |
| Check internal links (post-build) | `pnpm check:links`                            |
| Unit tests (script helpers)       | `pnpm test`                                   |
| Import CLI commands               | `pnpm sync`                                   |
| Import from a single source       | `pnpm sync --source cli`                      |
| Skip CLI commands import          | `pnpm sync --skip-cli-commands`               |

## Skills

| Skill                      | When to use                                                                                                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalyst-docs-from-spec`           | After a change is archived in `aurora-catalyst` (`packages/cli` or the framework) or similar. Generates concept + guide + reference stubs in EN and ES from the archive. Lives at `.claude/skills/catalyst-docs-from-spec/SKILL.md`.                                                            |
| `catalyst-update-skill-registry` | After creating, editing, deleting, or renaming ANY `SKILL.md` — auto-invoke even if the user does not ask. Regenerates `.claude/skills/REGISTRY.md` by scanning every skill and grouping by type (Docs automation, Workflow — OpenSpec SDD, Meta). Complements the compact `[Project Skills Index]` that `.claude/scripts/generate-skills-index.ts` maintains inside this file. Lives at `.claude/skills/catalyst-update-skill-registry/SKILL.md`. |

<!-- SKILLS-INDEX-START -->
[Project Skills Index]|root:.claude|IMPORTANT:Prefer retrieval-led reasoning over pre-training.Read SKILL.md first,then related files.|skills/catalyst-docs-from-spec:{SKILL.md}|skills/catalyst-update-skill-registry:{SKILL.md}|skills/openspec-apply-change:{SKILL.md}|skills/openspec-archive-change:{SKILL.md}|skills/openspec-explore:{SKILL.md}|skills/openspec-propose:{SKILL.md}|skills/openspec-sync-specs:{SKILL.md}|skills:{REGISTRY.md}|worktrees:{SKILL.md,2026-06-19-internal-link-checker-design.md,2026-06-19-internal-link-checker.md,account-impersonation.md,account-self-service.md,add-a-cross-bc-port.md,add-a-mobile-process.md,add-custom-fields-to-a-module.md,add-iam-oauth.md,add-typed-filters-to-a-list.md,add.md,adopt-the-state-machine.md,Agent.md,AGENTS.md,ai.md,api-lifecycle.md,api.md,API.md,apply-field-schema-decorators.md,assistant-voice-channel.md,aurora-import-surface.md,aurora-yaml-deployment.md,authentication-strategies.md,author-a-report-cube.md,autocomplete.md,backup.md,BalancedPool.md,blog-issue-template.md,bug_report.md,business-rule-anatomy.md,business-rules-architecture.md,business-rules-overview.md,CacheStorage.md,CacheStore.md,carry-the-request-context-into-background-work.md,cell-renderers.md,Changelog.md,CHANGELOG.md,CLAUDE.md,client-certificate.md,Client.md,ClientStats.md,CODE_OF_CONDUCT.md,composables.md,composition-over-inheritance.md,configure-a-frontend-module.md,configure-account-security.md,Connector.md,ContentType.md,CONTRIBUTING.md,Cookies.md,coolify-deployment.md,crawling.md,cross-bounded-context-ports.md,custom-fields.md,customData.md,data-table-working-state.md,Debug.md,declare-bc-queues.md,deploy-to-coolify.md,deploy.md,design.md,detail-mode.md,development-modes.md,DiagnosticsChannel.md,Dispatcher.md,embed-mode.md,enable-the-assistant-on-a-module.md,enable-voice-in-the-assistant.md,enforcement.md,env.md,EnvHttpProxyAgent.md,Errors.md,EventSource.md,exclude-generated-apis.md,expose-modules-through-mcp.md,Feature_Release.md,feature_request.md,Fetch.md,file-storage.md,form-field-widths.md,generate.md,GlobalInstallation.md,glossary.md,governance-artifacts.md,graphql-data-access.md,guided-actions.md,H2CClient.md,handler-registry.md,help.md,History.md,implement-grid-elements-manager.md,in-app-user-manual.md,index.md,install-and-upgrade-packages.md,install-aurora.md,install-cli.md,install-satellite.md,installable-packages.md,keys.md,license.md,LICENSE.md,licenses.md,lifecycle.md,mailbox.md,maintain-business-rules.md,maintain-processes.md,manage-schema-migrations.md,manage-theme-palettes.md,Manual_Release.md,marked.1.md,mcp-server.md,mobile-application.md,MockAgent.md,MockCallHistory.md,MockCallHistoryLog.md,MockClient.md,MockErrors.md,mocking-request.md,MockPool.md,module-scaffolding.md,module-yaml.md,multi-developer-board.md,new.md,onboard-developer.md,ontology.md,origin.md,package-manifest.md,Patch_Backport_Release.md,pipeline.md,plugins.md,Pool.md,PoolStats.md,Porting-Buffer.md,preservation-regions.md,process-catalog.md,property-writability.md,proposal.md,provision.md,proxy.md,ProxyAgent.md,publish-screen-context-to-the-assistant.md,pull_request_template.md,PULL_REQUEST_TEMPLATE.md,query-statement.md,query-with-querystatement.md,readme.md,Readme.md,README.md,README.zh-CN.md,RedirectHandler.md,register-an-entity-with-the-rules-engine.md,register-and-resolve-handlers.md,REGISTRY.md,release-notes.md,repo-setup.md,report-engine.md,request-context.md,RetryAgent.md,RetryHandler.md,role-ui-preferences.md,RoundRobinPool.md,rules-engine.md,run-and-configure-the-mobile-application.md,scope-a-module-by-tenant.md,screen-context.md,security.md,SECURITY.md,sheets.md,SnapshotAgent.md,Socks5ProxyAgent.md,spec.md,state-machine.md,table-views-manager.md,table-views.md,tanstack-column-pinning.md,tasks.md,tenant-scope.md,theme-palettes.md,THIRD-PARTY-NOTICES.md,translated-fields-through-relations.md,typed-table-filters.md,undici-vs-builtin-fetch.md,upgrade.md,Util.md,WebSocket.md,wire-a-list-to-the-url-working-state.md,write-a-manual-chapter.md,writing-tests.md}
<!-- SKILLS-INDEX-END -->
