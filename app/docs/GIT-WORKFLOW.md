# Focus Git workflow

This document defines the permanent branch model for Focus. The repository is
a static application: this workflow is governance only and adds no build step,
dependency or runtime change.

## 1. Permanent branches

Focus uses four permanent branches. Never rename, delete or replace them.

| Branch | Purpose |
|---|---|
| `main` | Stable production code. Cloudflare Pages deploys from this branch. |
| `develop` | Integration and pre-production validation. |
| `feature` | New functionality and implementations. |
| `fix` | Corrections, maintenance, repairs, audits and documentation fixes for existing behavior. |

`feature` and `fix` are permanent workstreams, not per-task branches. Do not
create `feature-x`, `fix-y` or similar branches for ordinary tasks.

## 2. Task classification

Classify every task before touching files:

- Use `feature` for new functionality, new views, new controls, new tools,
  new workflows, new integrations and other behavior that does not exist yet.
- Use `fix` for bug fixes, repairs, refactors, maintenance, security audits,
  security remediation, performance or accessibility corrections, regression
  fixes, configuration corrections, documentation corrections and test fixes.
- If the classification is ambiguous, explain the ambiguity and ask the owner.
- Do not use `feature` only because a fix is large, and do not use `fix` only
  because a new feature edits existing files. Classify by primary purpose.

## 3. Pre-work checks

Before every task:

1. Confirm the repository root.
2. Run `git status --short --branch`, `git branch -vv`, `git remote -v` and
   `git fetch origin`.
3. Inspect local and remote branches and their history relationship.
4. Check for uncommitted changes, untracked files and unpublished commits.
5. Verify the intended working branch is synchronized with its remote and with
   the latest `origin/develop` history.
6. Check for an open pull request and whether it belongs to the task.
7. Read the repository instructions and this document.

Never assume the local branches are current, `origin` is the only remote, or a
clean working tree has no unpublished commits.

If the working tree is dirty, do not discard, overwrite, reset, stash or move
uncommitted work. Do not use `git reset --hard`, `git clean -fd`,
`git push --force` or `git push --force-with-lease`. If switching branches
could affect uncommitted work, stop and ask the owner.

## 4. Branch rules

### `main` — production only

- Never edit files, commit or push directly on `main`.
- Never merge `feature` or `fix` into `main`.
- Never open a pull request from `feature` or `fix` to `main`.
- The only permitted source for changes entering `main` is `develop`.
- The only permitted integration path is a pull request `develop` → `main`.
- Promotion requires an explicit owner request, for example "Merge develop into
  main", "Promote develop to production", "Release the current develop
  version" or "Publish the current version to main". A completed task, green
  tests or a merged PR into `develop` is not authorization.
- If authorization is unclear, stop and ask.

### `develop` — integration only

- Never edit files, commit or push directly on `develop`.
- Normal incoming changes arrive only through pull requests from `feature` or
  `fix`.
- Do not automatically merge `main` into `develop`.
- Do not merge `develop` into `main` without explicit owner authorization.

### `feature` and `fix` — working branches

- Work on one working branch at a time. Do not run unrelated work in parallel
  on `feature` and `fix`.
- Keep one logical change per commit and push the working branch to its
  matching remote branch.
- Do not discard unique commits or reset a working branch to `main` or
  `develop`.
- Finish or safely preserve unfinished work before starting unrelated work on
  the same branch.

## 5. Normal development workflow

### Feature task

1. Fetch and verify the tree is clean.
2. Switch to `feature`.
3. Synchronize `feature` with the latest `origin/develop` without losing work.
4. Implement the feature and run the relevant checks.
5. Review the diff, commit on `feature` and push `origin/feature`.
6. Open a pull request `feature` → `develop`.
7. Wait for required checks, then merge into `develop` with a merge commit that
   preserves individual commits.

### Fix or maintenance task

Follow the same steps on `fix`:

1. Fetch and verify the tree is clean.
2. Switch to `fix`.
3. Synchronize `fix` with the latest `origin/develop`.
4. Perform the correction and run the relevant checks.
5. Review, commit on `fix` and push `origin/fix`.
6. Open a pull request `fix` → `develop`.
7. Wait for required checks, then merge into `develop` with a merge commit.

Never merge `feature` or `fix` directly into `develop` or `main` without a pull
request.

## 6. Pull request rules

Allowed pull request directions:

| Base | Permitted head |
|---|---|
| `develop` | `feature` |
| `develop` | `fix` |
| `main` | `develop` |

All other combinations are invalid. Before merging a pull request into
`develop`:

- Confirm the base is `develop` and the head is the correct permanent branch.
- Run the relevant tests and review the complete diff.
- Check for accidental files, secrets, local audit reports, private
  instructions, generated output or personal data.
- Confirm the PR contains no unrelated changes.
- Resolve conflicts without discarding work.

The agent may merge a completed `feature` or `fix` pull request into `develop`
after checks and review pass. This permission never applies to `main`.

## 7. Synchronizing working branches

After a merge into `develop`:

1. Fetch remote references.
2. Check that the target working branch has no uncommitted changes.
3. Merge the latest `origin/develop` into `feature` and `fix` when they are
   behind. Fast-forward when possible; otherwise use a safe merge commit that
   preserves both histories.
4. Resolve conflicts without losing work.
5. Push the synchronized working branches. Never force-push or rewrite shared
   history.
6. Do not merge `main` into `feature` or `fix` as routine synchronization.

If synchronization is unsafe, stop and report why.

## 8. Production promotion (`develop` → `main`)

Production promotion is privileged and requires an explicit owner request.

Before creating the production pull request:

1. Fetch and verify the current `origin/develop` and `origin/main` commits.
2. Confirm `develop` contains the intended changes and no work is pending.
3. Confirm there are no uncommitted changes.
4. Confirm all intended feature and fix pull requests are integrated.
5. Run the relevant test suite against the exact candidate code.
6. Review the diff between `main` and `develop` and check for unintended
   files, secrets or private data.
7. Inspect existing tags and the latest GitHub Release.
8. Determine the next Semantic Version and prepare the release notes.

The only valid production PR has base `main` and head `develop`. Merge it with
the repository's existing merge strategy (merge commit; never squash or
rebase-merge), verify the resulting remote `main` commit and record its SHA.
Do not add unrelated changes or modify application files on `main`.

## 9. Semantic versioning, tags and GitHub Releases

Cloudflare Pages deploys production from `main`, while GitHub Releases
document official versions. Every authorized production promotion receives an
annotated Git tag and a GitHub Release on the exact resulting `main` commit.

- Tag format: `vMAJOR.MINOR.PATCH` (for example `v1.1.0`).
- PATCH: backward-compatible bug fixes, maintenance and corrections.
- MINOR: new backward-compatible functionality.
- MAJOR: breaking or substantially incompatible changes.
- Use the highest applicable increment when a release mixes categories.
- Never reuse, move or overwrite an existing tag.
- Inspect existing tags and Releases before choosing a version.
- Release notes include version, release date, summary, new features,
  improvements, bug fixes, security changes when applicable and known
  limitations. Do not claim changes absent from the released commit or attach
  invented artifacts.
- Use `gh` to create the GitHub Release when available and authenticated. If
  unavailable, report the tag status and Release status separately and give
  the exact manual action.
- A merged production PR is not a public release until the tag and Release
  exist. Do not create tags or Releases without explicit owner authorization.

## 10. GitHub branch protection (manual configuration)

Local Git configuration does not protect the remote repository. Configure
Rulesets in the GitHub UI for `mfundora19/workout-tracker`. After saving,
verify the rules on a real pull request.

### `main`

- Require a pull request before merging.
- Block force pushes.
- Prevent branch deletion.
- Restrict direct updates: no bypass for ordinary pushes.
- Require the branch-policy status check named **`Branch policy`**.
- Because the policy check allows only `develop` as the head for PRs targeting
  `main`, verify that a `feature` or `fix` pull request to `main` fails it.

### `develop`

- Require a pull request before merging.
- Block force pushes.
- Prevent branch deletion.
- Require the branch-policy status check named **`Branch policy`**.
- Verify that only `feature` and `fix` pull requests pass, and that others
  fail.

### Release tags (`v*`)

- Create a tag ruleset targeting the `v*` pattern.
- Restrict tag creation to the owner or authorized maintainers.
- Prevent updating and deleting existing release tags where GitHub tag rulesets
  support those protections.
- Tag creation and tag protection are separate: a ruleset does not create the
  tag. Create release tags only during an authorized production promotion.
- If the GitHub plan does not offer tag rulesets, protect release tags by
  convention and verify tags manually before and after each release.

## 11. Automated branch policy validation

The workflow `.github/workflows/branch-policy.yml` runs on pull requests
targeting `develop` or `main`. It checks the actual PR base and head branches
and fails with a clear error for any pair other than:

- `feature` → `develop`
- `fix` → `develop`
- `develop` → `main`

The workflow has read-only permissions. It does not push, merge, tag, deploy
or modify repository files. Its job and status check name is **`Branch
policy`**.

The workflow detects invalid directions, but branch-origin enforcement is not
technically complete until the Rulesets for `main` and `develop` require the
`Branch policy` check and it has been verified on a real pull request.

## 12. Cloudflare compatibility

The intended Cloudflare Pages policy is:

- Production branch: `main`.
- Preview deployments: disabled for all other branches.
- No deployment from `develop`, `feature` or `fix`.

The workflow uses no build command and no dependencies. Do not add a build
system or application runtime dependency for Git governance.

## 13. Troubleshooting and conflicts

- **Working tree dirty before switching:** stop and preserve the changes. Do
  not stash or reset unless the owner authorizes it.
- **Branch behind `develop`:** merge `origin/develop` into the working branch,
  resolve conflicts, test and push. Do not force-push.
- **Conflicts during synchronization:** inspect the graph, identify the commits
  and files, resolve without dropping work, and test again. If resolution is
  unclear, stop and ask the owner.
- **Accidental commit on `main` or `develop`:** stop. Do not rewrite history
  without explicit authorization. Report the commit and propose a safe
  correction.
- **Invalid pull request direction:** the `Branch policy` check fails. Close
  the PR and recreate it with an allowed head and base.
- **Outdated working branch after a merge:** fetch, merge `origin/develop`
  into `feature` and `fix` as needed, and push.
- **Private files:** never commit `AGENTS.md`, local security reports
  (`SECURITY-REPORT-LOCAL*.md`), user data, backups or generated deployment
  output.
