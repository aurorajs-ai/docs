import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import {
  classify,
  run,
  parseWorktreeList,
  type ClassifyInput,
  type Decision,
  type PruneIO,
  type PullRequest,
  type WorktreeEntry,
} from '../prune.js';

const PORCELAIN = [
  'worktree /repo',
  'HEAD aaaaaaa1111111111111111111111111111111aa',
  'branch refs/heads/main',
  '',
  'worktree /repo/.claude/worktrees/T-398',
  'HEAD bbbbbbb2222222222222222222222222222222bb',
  'branch refs/heads/task/T-398',
  '',
  'worktree /repo/.claude/worktrees/dispatch-a',
  'HEAD ccccccc3333333333333333333333333333333cc',
  'detached',
  '',
].join('\n');

describe('parseWorktreeList', () => {
  it('reads path, head and branch name without the refs/heads/ prefix', () => {
    const [main, second] = parseWorktreeList(PORCELAIN);
    assert.deepEqual(main, {
      path: '/repo',
      head: 'aaaaaaa1111111111111111111111111111111aa',
      branch: 'main',
      prunable: false,
      locked: false,
    });
    assert.equal(second.path, '/repo/.claude/worktrees/T-398');
    assert.equal(second.branch, 'task/T-398');
  });

  it('reports a detached HEAD as a null branch', () => {
    const entries = parseWorktreeList(PORCELAIN);
    assert.equal(entries[2].branch, null);
  });

  it('reads the prunable and locked markers', () => {
    const entries = parseWorktreeList(
      [
        'worktree /repo',
        'HEAD a',
        'branch refs/heads/main',
        '',
        'worktree /repo/.claude/worktrees/gone',
        'HEAD b',
        'branch refs/heads/task/T-1',
        'prunable gitdir file points to non-existent location',
        '',
        'worktree /repo/.claude/worktrees/pinned',
        'HEAD c',
        'branch refs/heads/task/T-2',
        'locked reason',
        '',
      ].join('\n'),
    );
    assert.equal(entries[1].prunable, true);
    assert.equal(entries[1].locked, false);
    assert.equal(entries[2].locked, true);
    assert.equal(entries[2].prunable, false);
  });

  it('keeps the entry order, so the first one is the main checkout', () => {
    const entries = parseWorktreeList(PORCELAIN);
    assert.deepEqual(
      entries.map((entry) => entry.path),
      ['/repo', '/repo/.claude/worktrees/T-398', '/repo/.claude/worktrees/dispatch-a'],
    );
  });
});

const MAIN_ROOT = '/repo';
const WORKTREES_DIR = '/repo/.claude/worktrees';

const mainCheckout: WorktreeEntry = { path: MAIN_ROOT, head: 'main0000', branch: 'main', prunable: false, locked: false };

function worktree(name: string, branch: string | null, head = 'e3bcc6c'): WorktreeEntry {
  return { path: `${WORKTREES_DIR}/${name}`, head, branch, prunable: false, locked: false };
}

function pr(number: number, state: PullRequest['state'], branch: string, headRefOid = 'e3bcc6c'): PullRequest {
  return { number, state, headRefName: branch, headRefOid };
}

function input(overrides: Partial<ClassifyInput>): ClassifyInput {
  return {
    worktrees: [mainCheckout],
    branches: [{ name: 'main', head: 'main0000' }],
    dirtyPaths: [],
    pullRequests: [],
    currentRoot: MAIN_ROOT,
    defaultBranch: 'main',
    ...overrides,
  };
}

function only(decisions: Decision[]): Decision {
  assert.equal(decisions.length, 1, `expected one decision, got ${JSON.stringify(decisions)}`);
  return decisions[0];
}

describe('classify - worktrees', () => {
  const wt = worktree('T-398', 'task/T-398');

  it('removes a worktree whose PR is merged, head matches and tree is clean', () => {
    const decision = only(
      classify(input({ worktrees: [mainCheckout, wt], pullRequests: [pr(706, 'MERGED', 'task/T-398')] })),
    );
    assert.equal(decision.kind, 'worktree');
    assert.equal(decision.action, 'remove');
    assert.equal(decision.target, wt.path);
    assert.equal(decision.branch, 'task/T-398');
    assert.equal(decision.prNumber, 706);
    assert.match(decision.reason, /#706/);
  });

  it('keeps it when the local head differs from the merged PR head (commits after the merge)', () => {
    const decision = only(
      classify(
        input({ worktrees: [mainCheckout, wt], pullRequests: [pr(706, 'MERGED', 'task/T-398', 'otherhead')] }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /commits after the merge/);
  });

  it('keeps it when the tree has uncommitted or untracked changes', () => {
    const decision = only(
      classify(
        input({
          worktrees: [mainCheckout, wt],
          dirtyPaths: [wt.path],
          pullRequests: [pr(706, 'MERGED', 'task/T-398')],
        }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /uncommitted changes/);
  });

  it('keeps it when the PR is open', () => {
    const decision = only(
      classify(input({ worktrees: [mainCheckout, wt], pullRequests: [pr(611, 'OPEN', 'task/T-398')] })),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /pull request is open/);
  });

  it('keeps it when the only PR was closed without merge', () => {
    const decision = only(
      classify(input({ worktrees: [mainCheckout, wt], pullRequests: [pr(5, 'CLOSED', 'task/T-398')] })),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /closed without merge/);
  });

  it('keeps it when the branch has no PR', () => {
    const decision = only(classify(input({ worktrees: [mainCheckout, wt] })));
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /no pull request/);
  });

  it('ignores PRs of other branches', () => {
    const decision = only(
      classify(input({ worktrees: [mainCheckout, wt], pullRequests: [pr(9, 'MERGED', 'task/T-1')] })),
    );
    assert.equal(decision.action, 'keep');
  });

  it('does not list dispatcher slots, detached worktrees, worktrees outside .claude/worktrees or the main checkout', () => {
    const decisions = classify(
      input({
        worktrees: [
          mainCheckout,
          worktree('dispatch-a', null),
          worktree('dispatch-b', 'task/T-7'),
          worktree('detached-one', null),
          { path: '/elsewhere/other', head: 'e3bcc6c', branch: 'task/T-8', prunable: false, locked: false },
          { path: `${MAIN_ROOT}/.claude/worktrees-old/x`, head: 'e3bcc6c', branch: 'task/T-9', prunable: false, locked: false },
        ],
        pullRequests: [pr(1, 'MERGED', 'task/T-7'), pr(2, 'MERGED', 'task/T-8'), pr(3, 'MERGED', 'task/T-9')],
      }),
    );
    assert.deepEqual(
      decisions.filter((decision) => decision.kind === 'worktree'),
      [],
    );
  });

  it('keeps a prunable worktree (directory missing) and never removes it', () => {
    const gone: WorktreeEntry = { ...wt, prunable: true };
    const decision = only(
      classify(input({ worktrees: [mainCheckout, gone], pullRequests: [pr(706, 'MERGED', 'task/T-398')] })),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /directory is missing/);
  });

  it('keeps the worktree the command runs from, even when it qualifies', () => {
    const decision = only(
      classify(
        input({
          worktrees: [mainCheckout, wt],
          currentRoot: wt.path,
          pullRequests: [pr(706, 'MERGED', 'task/T-398')],
        }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /command runs from it/);
  });

  it('an OPEN PR wins over a merged one for the same branch', () => {
    const decision = only(
      classify(
        input({
          worktrees: [mainCheckout, wt],
          pullRequests: [pr(700, 'MERGED', 'task/T-398'), pr(650, 'OPEN', 'task/T-398')],
        }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /pull request is open/);
  });

  it('without an open PR the highest number decides: merged latest removes', () => {
    const decision = only(
      classify(
        input({
          worktrees: [mainCheckout, wt],
          pullRequests: [pr(700, 'CLOSED', 'task/T-398'), pr(710, 'MERGED', 'task/T-398')],
        }),
      ),
    );
    assert.equal(decision.action, 'remove');
    assert.equal(decision.prNumber, 710);
  });

  it('without an open PR the highest number decides: closed latest keeps', () => {
    const decision = only(
      classify(
        input({
          worktrees: [mainCheckout, wt],
          pullRequests: [pr(700, 'MERGED', 'task/T-398'), pr(710, 'CLOSED', 'task/T-398')],
        }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /closed without merge/);
  });
});

describe('classify - orphan branches', () => {
  it('removes a merged local branch with no worktree when the head matches', () => {
    const decision = only(
      classify(
        input({
          branches: [
            { name: 'main', head: 'main0000' },
            { name: 'feat/bpp', head: 'e3bcc6c' },
          ],
          pullRequests: [pr(649, 'MERGED', 'feat/bpp')],
        }),
      ),
    );
    assert.equal(decision.kind, 'branch');
    assert.equal(decision.action, 'remove');
    assert.equal(decision.target, 'feat/bpp');
    assert.match(decision.reason, /#649/);
  });

  it('keeps a merged orphan branch whose head differs from the PR head', () => {
    const decision = only(
      classify(
        input({
          branches: [{ name: 'feat/bpp', head: 'later' }],
          pullRequests: [pr(649, 'MERGED', 'feat/bpp')],
        }),
      ),
    );
    assert.equal(decision.action, 'keep');
    assert.match(decision.reason, /commits after the merge/);
  });

  it('keeps an orphan branch with an open PR, a closed PR or no PR', () => {
    const decisions = classify(
      input({
        branches: [
          { name: 'a', head: 'e3bcc6c' },
          { name: 'b', head: 'e3bcc6c' },
          { name: 'c', head: 'e3bcc6c' },
        ],
        pullRequests: [pr(1, 'OPEN', 'a'), pr(2, 'CLOSED', 'b')],
      }),
    );
    assert.deepEqual(
      decisions.map((decision) => decision.action),
      ['keep', 'keep', 'keep'],
    );
  });

  it('never lists the default branch, even when the main checkout sits on another branch', () => {
    const decisions = classify(
      input({
        worktrees: [{ ...mainCheckout, branch: 'chore/housekeeping' }],
        branches: [
          { name: 'main', head: 'main0000' },
          { name: 'chore/housekeeping', head: 'x' },
        ],
        pullRequests: [pr(1, 'MERGED', 'main', 'main0000')],
      }),
    );
    assert.deepEqual(decisions, []);
  });

  it('never lists a branch checked out in any worktree as an orphan, including dispatcher slots', () => {
    const decisions = classify(
      input({
        worktrees: [mainCheckout, worktree('dispatch-a', 'task/T-7'), worktree('T-398', 'task/T-398')],
        branches: [
          { name: 'task/T-7', head: 'e3bcc6c' },
          { name: 'task/T-398', head: 'e3bcc6c' },
        ],
        pullRequests: [pr(1, 'MERGED', 'task/T-7'), pr(2, 'MERGED', 'task/T-398')],
      }),
    );
    assert.equal(decisions.filter((decision) => decision.kind === 'branch').length, 0);
    assert.equal(decisions.length, 1);
  });
});

/** Head of every fake pull request and of every fake remote branch unless a test overrides it. */
const REMOTE_HEAD = 'e3bcc6c';

interface FakeIO extends PruneIO {
  calls: string[];
  lines: string[];
  errors: string[];
}

function fakeIO(overrides: Partial<PruneIO> = {}): FakeIO {
  const calls: string[] = [];
  const lines: string[] = [];
  const errors: string[] = [];
  return {
    calls,
    lines,
    errors,
    listWorktreesPorcelain: () =>
      [
        `worktree ${MAIN_ROOT}`,
        'HEAD main0000',
        'branch refs/heads/main',
        '',
        `worktree ${WORKTREES_DIR}/T-398`,
        'HEAD e3bcc6c',
        'branch refs/heads/task/T-398',
        '',
        `worktree ${WORKTREES_DIR}/T-399`,
        'HEAD e3bcc6d',
        'branch refs/heads/task/T-399',
        '',
      ].join('\n'),
    listLocalBranches: () => [
      { name: 'main', head: 'main0000' },
      { name: 'task/T-398', head: 'e3bcc6c' },
      { name: 'task/T-399', head: 'e3bcc6d' },
      { name: 'feat/bpp', head: 'e3bcc6c' },
    ],
    isDirty: () => false,
    listPullRequests: () => [
      pr(706, 'MERGED', 'task/T-398'),
      pr(649, 'MERGED', 'feat/bpp'),
      pr(800, 'OPEN', 'task/T-399'),
    ],
    currentRoot: () => MAIN_ROOT,
    removeWorktree: (path) => calls.push(`worktree remove ${path}`),
    deleteBranch: (name) => calls.push(`branch -D ${name}`),
    pullMain: (path) => calls.push(`pull ${path}`),
    remoteBranchHead: () => REMOTE_HEAD,
    deleteRemoteBranch: (name, expectedHead) => calls.push(`push --delete ${name} lease=${expectedHead}`),
    pruneWorktrees: () => calls.push('worktree prune'),
    log: (line) => lines.push(line),
    error: (line) => errors.push(line),
    ...overrides,
  };
}

describe('run', () => {
  it('fails with a non-zero exit and removes nothing when the pull requests cannot be read', () => {
    const io = fakeIO({
      listPullRequests: () => {
        throw new Error('gh: not logged in');
      },
    });
    const exitCode = run(['--yes'], io);
    assert.equal(exitCode, 1);
    assert.deepEqual(io.calls, []);
    assert.ok(io.errors.some((line) => line.includes('gh: not logged in')));
  });

  it('dry run lists decisions and calls no removal', () => {
    const io = fakeIO();
    const exitCode = run([], io);
    assert.equal(exitCode, 0);
    assert.deepEqual(io.calls, []);
    assert.ok(io.lines.some((line) => line.includes('remove') && line.includes('worktree') && line.includes('#706')));
    assert.ok(io.lines.some((line) => line.includes('remove') && line.includes('feat/bpp') && line.includes('#649')));
    assert.ok(io.lines.some((line) => line.includes('keep') && line.includes('T-399') && line.includes('#800')));
  });

  it('with --yes removes the worktree, then its branch, then the orphan branch, then prunes', () => {
    const io = fakeIO();
    const exitCode = run(['--yes'], io);
    assert.equal(exitCode, 0);
    assert.deepEqual(io.calls, [
      `worktree remove ${WORKTREES_DIR}/T-398`,
      `push --delete task/T-398 lease=${REMOTE_HEAD}`,
      'branch -D task/T-398',
      `push --delete feat/bpp lease=${REMOTE_HEAD}`,
      'branch -D feat/bpp',
      'worktree prune',
      `pull ${MAIN_ROOT}`,
    ]);
  });

  it('deletes the remote branch with the pull request head as the lease, between the worktree and the local branch', () => {
    const io = fakeIO({ remoteBranchHead: () => REMOTE_HEAD });
    assert.equal(run(['--yes'], io), 0);
    const remote = io.calls.indexOf(`push --delete task/T-398 lease=${REMOTE_HEAD}`);
    assert.ok(remote > io.calls.indexOf(`worktree remove ${WORKTREES_DIR}/T-398`));
    assert.ok(remote < io.calls.indexOf('branch -D task/T-398'));
  });

  it('skips the remote deletion and still deletes the local branch when the remote branch is gone', () => {
    const io = fakeIO({ remoteBranchHead: () => null });
    assert.equal(run(['--yes'], io), 0);
    assert.ok(!io.calls.some((call) => call.startsWith('push --delete')));
    assert.ok(io.calls.includes('branch -D task/T-398'));
    assert.ok(io.calls.includes('branch -D feat/bpp'));
    assert.deepEqual(io.errors, []);
  });

  it('keeps the local branch, prints the reason and exits non-zero when the remote branch moved', () => {
    const io = fakeIO({ remoteBranchHead: () => 'movedhead' });
    assert.equal(run(['--yes'], io), 1);
    assert.ok(!io.calls.some((call) => call.startsWith('push --delete')));
    assert.ok(!io.calls.some((call) => call.startsWith('branch -D')));
    assert.ok(io.errors.some((line) => line.includes('task/T-398') && line.includes('movedhead')));
  });

  it('keeps the local branch and exits non-zero when the remote deletion fails', () => {
    const io = fakeIO({
      deleteRemoteBranch: () => {
        throw new Error('stale info');
      },
    });
    assert.equal(run(['--yes'], io), 1);
    assert.ok(!io.calls.some((call) => call.startsWith('branch -D')));
    assert.ok(io.errors.some((line) => line.includes('stale info')));
  });

  it('dry run names the remote deletion and touches no remote branch', () => {
    const io = fakeIO();
    assert.equal(run([], io), 0);
    assert.deepEqual(io.calls, []);
    assert.ok(io.lines.some((line) => line.includes('remove worktree') && line.includes('remote branch')));
    assert.ok(io.lines.some((line) => line.includes('remove branch feat/bpp') && line.includes('remote branch')));
    assert.ok(io.lines.filter((line) => line.startsWith('keep')).every((line) => !line.includes('remote branch')));
  });

  it('reports a failed removal, skips that branch, continues and exits non-zero', () => {
    const io = fakeIO({
      removeWorktree: (path) => {
        throw new Error(`cannot remove ${path}`);
      },
    });
    const exitCode = run(['--yes'], io);
    assert.equal(exitCode, 1);
    assert.ok(!io.calls.includes('branch -D task/T-398'));
    assert.ok(io.calls.includes('branch -D feat/bpp'));
    assert.ok(io.errors.some((line) => line.includes('cannot remove') && line.includes('T-398')));
  });

  it('never dirty-checks prunable worktrees, dispatcher slots or the current worktree, and still lists the rest', () => {
    const checked: string[] = [];
    const io = fakeIO({
      listWorktreesPorcelain: () =>
        [
          `worktree ${MAIN_ROOT}`,
          'HEAD main0000',
          'branch refs/heads/main',
          '',
          `worktree ${WORKTREES_DIR}/gone`,
          'HEAD e3bcc6c',
          'branch refs/heads/task/T-1',
          'prunable gitdir file points to non-existent location',
          '',
          `worktree ${WORKTREES_DIR}/dispatch-a`,
          'HEAD e3bcc6c',
          'detached',
          '',
          `worktree ${WORKTREES_DIR}/T-398`,
          'HEAD e3bcc6c',
          'branch refs/heads/task/T-398',
          '',
          `worktree ${WORKTREES_DIR}/T-399`,
          'HEAD e3bcc6d',
          'branch refs/heads/task/T-399',
          '',
        ].join('\n'),
      currentRoot: () => `${WORKTREES_DIR}/T-399`,
      isDirty: (path) => {
        checked.push(path);
        if (path.endsWith('/gone') || path.includes('dispatch-') || path.endsWith('/T-399')) {
          throw new Error(`ENOENT ${path}`);
        }
        return false;
      },
    });
    const exitCode = run([], io);
    assert.equal(exitCode, 0);
    assert.deepEqual(checked, [`${WORKTREES_DIR}/T-398`]);
    assert.ok(io.lines.some((line) => line.includes('remove') && line.includes('T-398')));
    assert.ok(io.lines.some((line) => line.includes('keep') && line.includes('gone') && line.includes('directory is missing')));
  });

  it('fails with a non-zero exit and removes nothing when git cannot list the worktrees', () => {
    const io = fakeIO({
      listWorktreesPorcelain: () => {
        throw new Error('git: not a repository');
      },
    });
    assert.equal(run(['--yes'], io), 1);
    assert.deepEqual(io.calls, []);
  });

  it('fails with a non-zero exit and removes nothing when a candidate dirty check throws', () => {
    const io = fakeIO({
      isDirty: () => {
        throw new Error('git status failed');
      },
    });
    assert.equal(run(['--yes'], io), 1);
    assert.deepEqual(io.calls, []);
  });

  it('keeps the worktree it runs from', () => {
    const io = fakeIO({ currentRoot: () => `${WORKTREES_DIR}/T-398` });
    run(['--yes'], io);
    assert.ok(!io.calls.includes(`worktree remove ${WORKTREES_DIR}/T-398`));
  });

  it('rejects an unknown argument without touching anything', () => {
    const io = fakeIO();
    const exitCode = run(['--force'], io);
    assert.equal(exitCode, 1);
    assert.deepEqual(io.calls, []);
  });

  it('with --yes pulls the main checkout last, after the prune', () => {
    const io = fakeIO();
    assert.equal(run(['--yes'], io), 0);
    assert.equal(io.calls[io.calls.length - 1], `pull ${MAIN_ROOT}`);
    assert.equal(io.calls.filter((call) => call.startsWith('pull')).length, 1);
  });

  it('does not pull and says so when the main checkout is not on main', () => {
    const io = fakeIO({
      listWorktreesPorcelain: () =>
        [`worktree ${MAIN_ROOT}`, 'HEAD main0000', 'branch refs/heads/chore/housekeeping', ''].join('\n'),
    });
    assert.equal(run(['--yes'], io), 0);
    assert.ok(!io.calls.some((call) => call.startsWith('pull')));
    assert.ok(io.lines.some((line) => line.includes('not on main')));
  });

  it('prints git\'s error and exits non-zero when the pull fails', () => {
    const io = fakeIO({
      pullMain: () => {
        throw new Error('fatal: Not possible to fast-forward, aborting.');
      },
    });
    assert.equal(run(['--yes'], io), 1);
    assert.ok(io.errors.some((line) => line.includes('Not possible to fast-forward')));
  });

  it('pulls even when a removal failed', () => {
    const io = fakeIO({
      removeWorktree: () => {
        throw new Error('cannot remove');
      },
    });
    assert.equal(run(['--yes'], io), 1);
    assert.ok(io.calls.includes(`pull ${MAIN_ROOT}`));
  });

  it('dry run does not pull', () => {
    const io = fakeIO();
    run([], io);
    assert.ok(!io.calls.some((call) => call.startsWith('pull')));
  });
});
