---
title: "Pipeline"
---

`catalyst pipeline`
===================

Install a deploy workflow and its supporting files through the "aurora/scaffold" branch (interactive).

* [`catalyst pipeline`](#catalyst-pipeline)

## `catalyst pipeline`

Install a deploy workflow and its supporting files through the "aurora/scaffold" branch (interactive).

```
USAGE
  $ catalyst pipeline

DESCRIPTION
  Install a deploy workflow and its supporting files through the "aurora/scaffold" branch (interactive).

  Run it from the root of the project, on the branch that should receive the set. git must be on the PATH. It asks for
  the CI platform and the hosting platform (a prompt is skipped when only one option exists), then works like "catalyst
  add":

  1. It reads aurora.lock.yaml and refuses to run without it, or when the lockfile records a CLI version other than the
  running one: run "catalyst upgrade" first, because rendering at another version would upgrade the whole project as a
  side effect. It also refuses when the lockfile locks by bare name a package the running CLI does not ship, and when
  the "aurora/scaffold" branch is missing.
  2. It records the chosen set in aurora.lock.yaml as "pipeline: <ci-platform>/<hosting-platform>" (for example
  "pipeline: github/coolify"), renders the scaffold, the locked packages and the set's files into a temporary directory,
  and commits that rendering on "aurora/scaffold" without touching the working tree.
  3. It runs "git merge --no-edit aurora/scaffold" on the checked-out branch. The command never copies a file into the
  working tree: the merge does, and the merge commit is the record.

  From then on "catalyst upgrade" and "catalyst add" render the declared set too, so a template fix reaches the project
  through the three-way merge: a file you never changed takes the new content, a file you changed keeps your edits and
  receives only the set's own delta. A lockfile without the field renders no pipeline file; the CLI never infers a set
  from the files in the project.

  An existing file is merged, never overwritten, so the command has no overwrite flag. When you and the set change the
  same lines, the command exits non-zero, lists the conflicted files and leaves the merge in progress: resolve the
  markers, then "git add" and "git commit", or discard it with "git merge --abort".

  To adopt a project that already holds the files: run "catalyst upgrade" first if its lockfile is behind, then this
  command once. "aurora/scaffold" has no base for those files yet, so git merges them as two additions of the same path:
  files identical to the set merge cleanly, files that differ conflict once. After that commit "aurora/scaffold" holds
  the base and every later upgrade is a true three-way merge. Push "aurora/scaffold" together with the merged branch.

  To restore a pipeline file to its pristine rendering: git checkout aurora/scaffold -- <path>
  To undo a conflicted run: git merge --abort
  To undo a completed run: git reset --hard ORIG_HEAD

EXAMPLES
  $ catalyst pipeline
```

_See code: [src/commands/pipeline/index.ts](https://github.com/avvale/aurora-catalyst/blob/main/packages/cli/src/commands/pipeline/index.ts)_
