/**
 * `pnpm worktree:prune` — removes the interactive git worktrees and local branches that the
 * Worktree Gate leaves behind once their pull request has merged.
 *
 * Dry run by default; `--yes` removes.
 *
 * Ported from aurora-catalyst `scripts/worktree/prune.ts` (spec: `openspec/specs/worktree-prune`
 * there). Keep both copies in step. The `dispatch-*` exclusion has no use in this repo, which has
 * no dispatcher, and is kept only so the two copies stay identical in behavior.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export interface WorktreeEntry {
  path: string;
  head: string;
  /** Branch name without `refs/heads/`; null when the HEAD is detached. */
  branch: string | null;
  /** The directory is gone; `git worktree prune` can drop the entry. */
  prunable: boolean;
  locked: boolean;
}

/** Parses `git worktree list --porcelain`. The first entry is the main checkout. */
export function parseWorktreeList(porcelain: string): WorktreeEntry[] {
  const entries: WorktreeEntry[] = [];
  const blocks = porcelain.split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.length > 0);
    const pathLine = lines.find((line) => line.startsWith('worktree '));
    if (pathLine === undefined) continue;

    const headLine = lines.find((line) => line.startsWith('HEAD '));
    const branchLine = lines.find((line) => line.startsWith('branch '));
    entries.push({
      path: pathLine.slice('worktree '.length),
      head: headLine === undefined ? '' : headLine.slice('HEAD '.length),
      branch: branchLine === undefined ? null : branchLine.slice('branch '.length).replace(/^refs\/heads\//, ''),
      prunable: lines.some((line) => line === 'prunable' || line.startsWith('prunable ')),
      locked: lines.some((line) => line === 'locked' || line.startsWith('locked ')),
    });
  }

  return entries;
}

export const PR_STATE = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  MERGED: 'MERGED',
} as const;

export type PullRequestState = (typeof PR_STATE)[keyof typeof PR_STATE];

export interface PullRequest {
  number: number;
  state: PullRequestState;
  headRefName: string;
  headRefOid: string;
}

export interface LocalBranch {
  name: string;
  head: string;
}

export interface ClassifyInput {
  /** Output of the porcelain parser; the first entry is the main checkout. */
  worktrees: WorktreeEntry[];
  branches: LocalBranch[];
  /** Worktree paths with uncommitted or untracked changes. */
  dirtyPaths: string[];
  pullRequests: PullRequest[];
  /** Root of the worktree the command runs from. */
  currentRoot: string;
  defaultBranch: string;
}

export const ACTION = {
  REMOVE: 'remove',
  KEEP: 'keep',
} as const;

export const KIND = {
  WORKTREE: 'worktree',
  BRANCH: 'branch',
} as const;

export interface Decision {
  kind: (typeof KIND)[keyof typeof KIND];
  action: (typeof ACTION)[keyof typeof ACTION];
  /** Worktree path, or branch name for an orphan branch. */
  target: string;
  branch: string;
  prNumber?: number;
  /** Head commit of the merged pull request; set on `remove` decisions only. */
  prHead?: string;
  reason: string;
}

const WORKTREES_SEGMENT = '/.claude/worktrees/';
const DISPATCH_PREFIX = 'dispatch-';

interface MergeVerdict {
  action: Decision['action'];
  reason: string;
  prNumber?: number;
  prHead?: string;
}

/** A branch qualifies only with a MERGED PR whose head commit is the local head. */
function judgeBranch(branch: string, localHead: string, pullRequests: PullRequest[]): MergeVerdict {
  const ofBranch = pullRequests.filter((candidate) => candidate.headRefName === branch);
  if (ofBranch.length === 0) {
    return { action: ACTION.KEEP, reason: 'no pull request' };
  }

  const open = ofBranch.find((candidate) => candidate.state === PR_STATE.OPEN);
  if (open !== undefined) {
    return { action: ACTION.KEEP, reason: `pull request is open (#${open.number})`, prNumber: open.number };
  }

  const latest = ofBranch.reduce((highest, candidate) => (candidate.number > highest.number ? candidate : highest));
  if (latest.state !== PR_STATE.MERGED) {
    return {
      action: ACTION.KEEP,
      reason: `pull request closed without merge (#${latest.number})`,
      prNumber: latest.number,
    };
  }

  if (latest.headRefOid !== localHead) {
    return {
      action: ACTION.KEEP,
      reason: `has commits after the merge (#${latest.number})`,
      prNumber: latest.number,
    };
  }

  return {
    action: ACTION.REMOVE,
    reason: `pull request merged (#${latest.number})`,
    prNumber: latest.number,
    prHead: latest.headRefOid,
  };
}

/** Interactive worktrees under `<main>/.claude/worktrees/`: not dispatcher slots, not detached. */
export function isCandidateWorktree(entry: WorktreeEntry, mainRoot: string): boolean {
  if (entry.branch === null) return false;
  const prefix = `${mainRoot}${WORKTREES_SEGMENT}`;
  if (!entry.path.startsWith(prefix)) return false;
  const name = entry.path.slice(prefix.length);
  return !name.startsWith(DISPATCH_PREFIX);
}

/** Pure decision: one entry per candidate worktree and per orphan local branch. */
export function classify(input: ClassifyInput): Decision[] {
  const [mainCheckout, ...linked] = input.worktrees;
  const decisions: Decision[] = [];

  for (const entry of linked) {
    if (entry.branch === null || !isCandidateWorktree(entry, mainCheckout.path)) continue;
    const base = { kind: KIND.WORKTREE, target: entry.path, branch: entry.branch };

    if (entry.prunable) {
      decisions.push({ ...base, action: ACTION.KEEP, reason: 'directory is missing (run git worktree prune)' });
      continue;
    }

    if (entry.path === input.currentRoot) {
      decisions.push({ ...base, action: ACTION.KEEP, reason: 'the command runs from it' });
      continue;
    }

    const verdict = judgeBranch(entry.branch, entry.head, input.pullRequests);
    if (verdict.action === ACTION.REMOVE && input.dirtyPaths.includes(entry.path)) {
      decisions.push({
        ...base,
        action: ACTION.KEEP,
        reason: `has uncommitted changes (#${verdict.prNumber})`,
        prNumber: verdict.prNumber,
      });
      continue;
    }
    decisions.push({ ...base, ...verdict });
  }

  const checkedOut = new Set(input.worktrees.map((entry) => entry.branch));
  for (const branch of input.branches) {
    if (branch.name === input.defaultBranch || checkedOut.has(branch.name)) continue;
    decisions.push({
      kind: KIND.BRANCH,
      target: branch.name,
      branch: branch.name,
      ...judgeBranch(branch.name, branch.head, input.pullRequests),
    });
  }

  return decisions;
}

/** Everything the command needs from the outside world; injected so the failure path is testable. */
export interface PruneIO {
  listWorktreesPorcelain(): string;
  listLocalBranches(): LocalBranch[];
  isDirty(worktreePath: string): boolean;
  /** Throws when GitHub cannot be read. */
  listPullRequests(): PullRequest[];
  currentRoot(): string;
  removeWorktree(worktreePath: string): void;
  deleteBranch(branch: string): void;
  /** Head commit of `origin/<branch>`; null when the remote has no such branch. */
  remoteBranchHead(branch: string): string | null;
  /** Deletes `origin/<branch>` only while it still points at `expectedHead`. */
  deleteRemoteBranch(branch: string, expectedHead: string): void;
  /** Fast-forwards `main` of the checkout at `mainCheckoutPath` from `origin`; throws when git refuses. */
  pullMain(mainCheckoutPath: string): void;
  pruneWorktrees(): void;
  log(line: string): void;
  error(line: string): void;
}

const DEFAULT_BRANCH = 'main';
const APPLY_FLAG = '--yes';

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const stderr = (error as { stderr?: Buffer | string }).stderr;
    const detail = stderr === undefined ? '' : stderr.toString().trim();
    return detail === '' ? error.message : `${error.message}\n${detail}`;
  }
  return String(error);
}

function formatDecision(decision: Decision): string {
  const remoteNote = decision.action === ACTION.REMOVE ? ' (remote branch deleted too)' : '';
  return `${decision.action} ${decision.kind} ${decision.target} - ${decision.reason}${remoteNote}`;
}

/** Deletes `origin/<branch>` when it still holds the merged head; throws when it moved. */
function deleteRemoteBranchOfMerged(io: PruneIO, branch: string, prHead: string): void {
  const remoteHead = io.remoteBranchHead(branch);
  // An absent ref is the normal outcome (GitHub may have deleted it), and the lease below cannot
  // tell it apart from a moved one: both come back as the same rejection.
  if (remoteHead === null) return;
  if (remoteHead !== prHead) {
    throw new Error(`origin/${branch} points at ${remoteHead}, not at the merged pull request head ${prHead}`);
  }
  io.deleteRemoteBranch(branch, prHead);
}

/** Returns the process exit code. Dry run unless `--yes` is passed. */
export function run(args: string[], io: PruneIO): number {
  const unknown = args.filter((arg) => arg !== APPLY_FLAG);
  if (unknown.length > 0) {
    io.error(`Unknown argument: ${unknown.join(' ')}. Usage: pnpm worktree:prune [${APPLY_FLAG}]`);
    return 1;
  }
  const apply = args.includes(APPLY_FLAG);

  let decisions: Decision[];
  let mainCheckout: WorktreeEntry;
  try {
    const worktrees = parseWorktreeList(io.listWorktreesPorcelain());
    const currentRoot = io.currentRoot();
    let linked: WorktreeEntry[];
    [mainCheckout, ...linked] = worktrees;
    // Only worktrees classify() may remove are inspected: git status throws on a missing directory
    // and has no business running inside a live dispatcher slot.
    const dirtyPaths = linked
      .filter((entry) => isCandidateWorktree(entry, mainCheckout.path) && !entry.prunable && entry.path !== currentRoot)
      .filter((entry) => io.isDirty(entry.path))
      .map((entry) => entry.path);
    decisions = classify({
      worktrees,
      branches: io.listLocalBranches(),
      dirtyPaths,
      pullRequests: io.listPullRequests(),
      currentRoot,
      defaultBranch: DEFAULT_BRANCH,
    });
  } catch (error) {
    io.error(`Cannot decide, nothing was removed: ${describeError(error)}`);
    return 1;
  }

  for (const decision of decisions) {
    io.log(formatDecision(decision));
  }
  if (!apply) return 0;

  let failed = false;
  let removedWorktree = false;
  for (const decision of decisions.filter((candidate) => candidate.action === ACTION.REMOVE)) {
    try {
      if (decision.kind === KIND.WORKTREE) {
        io.removeWorktree(decision.target);
        removedWorktree = true;
      }
      if (decision.prHead !== undefined) {
        deleteRemoteBranchOfMerged(io, decision.branch, decision.prHead);
      }
      io.deleteBranch(decision.branch);
      io.log(`removed ${decision.kind} ${decision.target}`);
    } catch (error) {
      failed = true;
      io.error(`failed ${decision.kind} ${decision.target}: ${describeError(error)}`);
    }
  }

  if (removedWorktree) {
    try {
      io.pruneWorktrees();
    } catch (error) {
      failed = true;
      io.error(`failed worktree prune: ${describeError(error)}`);
    }
  }

  if (mainCheckout.branch === DEFAULT_BRANCH) {
    try {
      io.pullMain(mainCheckout.path);
    } catch (error) {
      failed = true;
      io.error(`failed ${DEFAULT_BRANCH} pull: ${describeError(error)}`);
    }
  } else {
    io.log(`main checkout is not on ${DEFAULT_BRANCH}, not pulling`);
  }

  return failed ? 1 : 0;
}

function git(args: string[], cwd?: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function realIO(): PruneIO {
  return {
    listWorktreesPorcelain: () => git(['worktree', 'list', '--porcelain']),
    listLocalBranches: () =>
      git(['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads'])
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => {
          const [name, head] = line.split(' ');
          return { name, head };
        }),
    isDirty: (worktreePath) => git(['status', '--porcelain'], worktreePath).trim().length > 0,
    listPullRequests: () =>
      JSON.parse(
        execFileSync(
          'gh',
          ['pr', 'list', '--state', 'all', '--limit', '1000', '--json', 'number,state,headRefName,headRefOid'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        ),
      ) as PullRequest[],
    currentRoot: () => git(['rev-parse', '--show-toplevel']).trim(),
    removeWorktree: (worktreePath) => {
      git(['worktree', 'remove', worktreePath]);
    },
    deleteBranch: (branch) => {
      git(['branch', '-D', branch]);
    },
    remoteBranchHead: (branch) => {
      const [head] = git(['ls-remote', 'origin', `refs/heads/${branch}`]).split('\t');
      return head === '' ? null : head;
    },
    deleteRemoteBranch: (branch, expectedHead) => {
      git(['push', `--force-with-lease=refs/heads/${branch}:${expectedHead}`, 'origin', '--delete', branch]);
    },
    pullMain: (mainCheckoutPath) => {
      git(['-C', mainCheckoutPath, 'pull', '--ff-only', 'origin', DEFAULT_BRANCH]);
    },
    pruneWorktrees: () => {
      git(['worktree', 'prune']);
    },
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  };
}

const isEntryPoint = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  process.exitCode = run(process.argv.slice(2), realIO());
}
