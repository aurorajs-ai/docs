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
- **Every time you open a PR, ask the user whether you should merge it and clean up for them.** Say in the question that a merge to `main` deploys the site. The answer covers that PR only, at its current head commit: ask again for another PR, or when the branch moves for any reason other than your own fixes to a failed check or a conflict (below).
  - **Yes** → note the head commit (`<sha>`: what the yes covers) and watch the checks in the background (`gh pr checks <n> --watch`). When the watch ends, decide on what GitHub reports (`gh pr checks <n> --json name,bucket,link` and `gh pr view <n> --json mergeable,headRefOid`), never on the exit code: a dropped connection also exits 1. Pending checks or GitHub out of reach → keep watching. No check registered five minutes after opening → say so and ask whether to merge without CI.
    - At least one check is reported and every one passed or was skipped, or the user said yes to merging without CI → `gh pr merge <n> --merge --match-head-commit <sha>`, then the cleanup steps below with `pnpm worktree:prune --yes` and no further question, and report what it removed. If GitHub or the permission check refuses the merge, report it, do not prune, and leave the merge to the user. If the prune fails only in its final pull of `main`, report git's error and repeat nothing: the merge and the removals are done.
    - A check failed or was cancelled, or the PR has conflicts (GitHub then starts no workflow, so waiting never ends) → do not merge yet: fix it yourself and loop until the PR merges, with no question and no report in between. Each round: find the cause in the failed job's log or the conflict, fix it, push, note the new head as `<sha>` — the yes still covers it — and watch again.
      - Stop and ask only when a decision belongs to the user: a material ambiguity, a fix that changes what the PR delivers or drops or weakens a check, a page renamed or deleted, or a cause you cannot find or cannot fix from here. The answer resumes the loop; the yes stays valid.
      - After the merge and the cleanup, report what happened: each failure, its cause and the fix applied.
  - **No** → the user merges. When they confirm the PR merged, follow the cleanup steps with `pnpm worktree:prune`, show the list, and run it with `--yes` only after they confirm.
  - **Cleanup steps**: leave the worktree (`ExitWorktree`) if the session is in one, switch the main checkout to `main` (otherwise the command skips the branch checked out there and does not pull), and run the command from it.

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
| List merged worktrees / branches  | `pnpm worktree:prune`                         |
| Remove them (see **Rules**)       | `pnpm worktree:prune --yes`                   |

`pnpm worktree:prune` (ported from `aurora-catalyst`, keep both copies in step) only lists by default. It marks a worktree under `.claude/worktrees/`, or a local branch without a worktree, for removal only when its PR is MERGED, the local head equals the PR head and the tree is clean; open, closed-unmerged, PR-less and dirty ones are kept. With `--yes` it removes the worktree, deletes the branch on `origin` (only while it still points at the PR head — this repo does not delete head branches on merge) and locally, then fast-forwards `main`. When to run it after a merge: see **Rules**.

## Skills

| Skill                      | When to use                                                                                                                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalyst-docs-from-spec`           | After a change is archived in `aurora-catalyst` (`packages/cli` or the framework) or similar. Generates concept + guide + reference stubs in EN and ES from the archive. Lives at `.claude/skills/catalyst-docs-from-spec/SKILL.md`.                                                            |
| `catalyst-update-skill-registry` | After creating, editing, deleting, or renaming ANY `SKILL.md` — auto-invoke even if the user does not ask. Regenerates `.claude/skills/REGISTRY.md` by scanning every skill and grouping by type (Docs automation, Workflow — OpenSpec SDD, Meta). Complements the compact `[Project Skills Index]` that `.claude/scripts/generate-skills-index.ts` maintains inside this file. Lives at `.claude/skills/catalyst-update-skill-registry/SKILL.md`. |

<!-- SKILLS-INDEX-START -->
[Project Skills Index]|root:.claude|IMPORTANT:Prefer retrieval-led reasoning over pre-training.Read SKILL.md first,then related files.|skills/catalyst-docs-from-spec:{SKILL.md}|skills/catalyst-update-skill-registry:{SKILL.md}|skills/openspec-apply-change:{SKILL.md}|skills/openspec-archive-change:{SKILL.md}|skills/openspec-explore:{SKILL.md}|skills/openspec-propose:{SKILL.md}|skills/openspec-sync-specs:{SKILL.md}|skills:{REGISTRY.md}
<!-- SKILLS-INDEX-END -->
