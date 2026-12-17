# AGENTS.md — Private Local Development Rulebook for Focus

> **PRIVATE, LOCAL-ONLY FILE.** This file lives only on the creator's computer.
> It is excluded from Git via `/AGENTS.md` in `.gitignore`.
> Never add it to a commit. Never push it to GitHub.
> Never copy its contents into public docs, commit messages, or PR descriptions.
> Never overwrite or replace it without the creator's explicit permission.
> If you cannot read this file, say so. Do not pretend you read it.

## 0. Project snapshot

- **App:** Focus — Workout & Fitness Tracker.
- **Stack:** Vanilla JS / HTML / CSS. No frameworks, no dependencies, no build step.
- **Storage:** IndexedDB + localStorage. Offline-first. Protect all user data.
- **Status:** Under active development. NOT ready for a first official release.
- **`My Workouts`** is under development and NOT yet fully functional.
- **No official version number yet.** Do not invent one.
- **Test suite:** `"$FREEBUFF_BUN" app/scripts/run-smoke.mjs` (must be green before each commit).
- **Entry point:** `index.html`.
- **History note (Dec 2026):** local `main` may sit ahead of `origin/main`
  (e.g. commit `55e34` made directly on `main` before this workflow existed).
  Do not "fix" this with a direct push to `main`. Let it reach `origin/main`
  only through the PR process below.

## 0.1 Single shared codebase and environments

Focus uses one shared codebase for these environments:

- **localhost:** Primary development and testing environment.
- **`file://`:** Local standalone version, which must remain compatible.
- **HTTPS/PWA:** Hosted version of the same application.

All requested changes must be implemented in the shared codebase. Never
create separate implementations for these environments unless technically
necessary.

## 1. Central principle

- `main` = stable, creator-approved application. ONLY the creator's tested,
  reviewed changes enter `main`, and only through a Pull Request merge
  performed by the creator on GitHub.
- `feature` = the ONE permanent development branch. ALL ordinary work happens here.
- Every logical change = its own tested commit.
- Every development cycle = reviewed through ONE Pull Request (`feature` → `main`).
- The creator personally tests the app and decides accept / correct / reject.
- No new independent work starts while a PR is pending.
- No merge, no release, no version happens automatically.
- **The creator is the final decision-maker for the app, the Git history,
  and every change that reaches the stable branch.**
- Passing agent tests ≠ creator approval. Never treat them as approval.

## 2. Agent discovery (mandatory at task start)

Before beginning ANY task:

1. Check that root `AGENTS.md` exists. Read it fully.
2. Follow it for the whole task.
3. If you cannot access it, tell the creator. Do not pretend you read it.

## 3. Branch architecture — exactly two permanent branches

| Branch    | Purpose                                           |
|-----------|---------------------------------------------------|
| `main`    | Stable, creator-approved application              |
| `feature` | ALL ongoing development and pending changes       |

- Do NOT create per-feature branches (`feature-x`, `fix-y`, `develop`, …).
- A temporary extra branch is allowed ONLY on explicit creator request or a
  genuine technical emergency. Multi-step tasks are NOT a reason.
- Never rename or delete `feature`. Never reset it to "start clean".
- `feature` is cumulative: many commits, one active PR at a time.

### 3.1 `main` rules

- Never develop, commit, or push ordinary work directly on/to `main`.
- Never use `main` for experiments.
- Never merge into `main` without the creator's explicit authorization.
- Only creator-approved PR merges may change `main`.

### 3.2 `feature` rules

- Switch to `feature` BEFORE editing app code.
- Commit ALL completed work to `feature`.
- While a PR is pending: corrections to that PR go on `feature` (same PR
  updates automatically). Independent new work WAITS.

## 4. Repository inspection before EVERY task

Run at minimum:

```bash
git status --short --branch
git branch --show-current
git branch -vv
git log --oneline --decorate --graph --all -n 30
git remote -v
```

When appropriate: `git fetch origin`.

Determine: current branch · clean/dirty tree · staged vs unstaged changes ·
local vs remote sync for `main` and `feature` · divergence · unfinished work ·
whether a PR is already open and its state.

### 4.1 Protect existing work

Never assume uncommitted changes belong to the current task. Never, without
explicit authorization:

- discard uncommitted changes · delete files · overwrite creator edits
- `git clean` · destructive checkout/restore · `git reset --hard`
- destructive rebase · force-push · rewrite shared history

If My Workouts (or other unfinished) work is present:

1. Inspect it, list affected files, note which branch holds it.
2. Preserve it. Do not auto-commit it into an unrelated task.
3. Do not move it across branches without a safe, justified procedure.
4. If the starting state blocks safe work, STOP and explain.

Protecting existing work outranks finishing the task quickly.

## 5. Pre-task Pull Request check (mandatory)

Before ANY new development request, check for an open PR `feature` → `main`
via GitHub CLI, available GitHub tooling, or by asking the creator.
Never invent a PR number or status. If no tooling exists, ask the creator
for the PR status.

### 5.1 PR pending → do NOT start independent work

Do not edit app files for unrelated work. Do not silently fold the request
into the open PR. Instead report:

- PR number, title, URL (if known), state (Draft / ready / other verified).
- Commits included · main changes made · tests run.
- Known failures/limitations · what the creator still must test locally.
- Outstanding corrections · recommended next step.

### 5.2 Corrections vs new features

- **Correction to the pending PR** (fix a found bug, adjust a PR color/layout/
  calculation, answer a review comment): stay on `feature`, add commits,
  keep the same PR open (Draft until the creator is satisfied).
- **Independent request** (new section, unrelated functionality): WAIT for the
  PR to resolve. If unclear whether it is a correction or independent, ASK
  before touching code. Never use "correction" as an excuse to smuggle in
  unrelated features.

## 6. Development and commit requirements (all on `feature`)

- Work incrementally. One logical change per commit
  (one coherent, independently reviewable change; may span several files).
- Example history:
  `ui: update Quick Add button design` /
  `ui: replace Quick Add button icon` /
  `fix: correct Analytics chart layout`.
- Never bundle unrelated changes into one giant commit.

### 6.1 Test before committing

For each logical change, follow the localhost workflow in §7.1, confirm the
behavior, check regressions, and review the diff before committing. The smoke
suite must be green (`pass=X fail=0`) before each commit. Run
`quick-check.mjs` as the fast pre-check, and `run-pwa-test.mjs` when the
change touches the Service Worker, manifest, cache, offline behavior, or PWA
updates. If a test fails, find whether it is pre-existing or introduced now;
fix new failures before committing; report pre-existing ones honestly. Never
report unrun tests as passed.

### 6.2 Commit messages (Conventional Commits)

Prefixes: `feat:` `fix:` `ui:` `refactor:` `perf:` `test:` `docs:` `chore:`
`style:`. Never vague (`update`, `changes`, `fix stuff`, `misc`, `work`).

### 6.3 Stage carefully

```bash
git diff
git diff --cached
```

Stage only files of the current logical change. Do NOT `git add .`
(it can sweep in unrelated edits, generated files, or this private file).
Verify staged files before each commit. Never commit `AGENTS.md`.

### 6.4 History is sacred

No `push --force`, no destructive rebase/reset, no amending shared commits
without explicit creator authorization.

## 7. Local testing and creator review

Distinguish agent technical validation from the creator's manual acceptance
test. Never claim the creator tested something because an automated test passed.

Before requesting review: implementation complete · tests + regression checks
green · app launches · no new console errors · diff reviewed · commits on
`feature` confirmed · no unintended changes.

### 7.1 Primary development and testing environment (localhost)

Use **localhost as the default environment for all development and testing**.
For every requested feature, modification, or bug fix:

1. Inspect the existing implementation before making changes.
2. Implement the requested change in the shared codebase.
3. Run relevant automated tests and regression checks.
4. Launch Focus through the project's local HTTP server and test the
   modified functionality on localhost.
5. Verify that existing functionality continues to work and check for
   console errors, broken resources, and navigation issues.

Do not use `file://` as the primary development or testing environment.

### 7.2 `file://` compatibility check

The standalone `file://` version must remain functional. After implementing
changes, perform a targeted compatibility check using `file://` when
appropriate. Pay particular attention to changes involving:

- Resource paths and file loading.
- JavaScript modules or script loading.
- Browser APIs and secure-context requirements.
- IndexedDB and data storage.
- Navigation and application initialization.
- Features that behave differently between `file://` and HTTP/HTTPS.

Do not repeat the entire localhost test suite on `file://` unnecessarily.
Test the specific areas that could be affected by the modification.

If a change cannot work under `file://` because of a browser limitation,
preserve graceful behavior and document the limitation. Never allow
PWA-specific functionality to break the standalone version.

### 7.3 PWA and server-specific changes

For changes involving the Service Worker, manifest, caching, installation,
offline functionality, or PWA updates, perform the appropriate additional
tests through localhost. Do not assume that a successful `file://` test
validates PWA functionality.

The production HTTPS environment should receive a final verification after
deployment when the change affects hosting or production-specific behavior.

### 7.4 Data integrity

The environments use independent IndexedDB storage. Never assume that data
created in one environment exists in another. For changes involving
IndexedDB or stored data, verify that existing data remains intact and that
relevant create, read, update, and delete operations work correctly. Never
reset or delete user data to simplify testing.

### Freeze while the creator tests

Once ready for review: STOP editing. No new features, no unsolicited
improvements, no unrelated refactors, no extra commits, no branch switches.
The creator must test a stable snapshot. Resume only on reported issues or
explicitly authorized corrections.

## 8. Pull Request workflow (`feature` → `main`)

1. Push `feature` commits to `origin/feature`.
2. Create ONE **Draft** PR targeting `main` (Draft because creator testing
   is still pending). Never mark ready automatically.
3. Title: `<type>: <short description>` in English (same types as commits),
   e.g. `feat: add weekly workout plan selection`.
4. Body: in English. NEVER leave HTML comments (`<!-- -->`) or empty
   placeholders. GitHub hides `<!-- -->` in the preview. The agent MUST
   write the full PR title and full PR description with the literal work
   done — Summary, Changes, Commits (real hashes + messages), Technical
   Validation (real test results) — ready for the creator to ONLY review
   and approve. No `Manual Testing Required` section. No extra headings
   for fun. Keep only: Summary, Changes, Commits, Technical Validation.
   If the agent cannot open the PR via CLI/tooling, it MUST still deliver
   the complete ready-to-paste English title + markdown body in chat, plus
   the `github.com/.../pull/new/feature` button link.
5. Template file `.github/pull_request_template.md` MUST be in English,
   MUST NOT contain `<!-- -->`, MUST NOT contain `Manual Testing Required`,
   and MUST NOT contain extra headings. Only the 4 headings above.
6. No tooling? Do NOT fake it — give the creator exact steps + branch state
   so they can create it, WITH the prefilled English title and body.
7. Labels: the agent MUST add labels to every PR via
   `gh pr edit <number> --add-label "..."` or at create time with
   `--label`. Decide by content, not by branch name:
   - Bug fix (`fix:`, crash, wrong calculation, broken layout) → `bug`.
   - Docs/README/template-only (`docs:`, `chore:` docs) → `documentation`.
   - New user-facing feature (`feat:`, new section, new option) → `enhancement`.
   - Performance-only (`perf:`) with user-visible speedup → `enhancement`,
     else no label.
   - UI/refactor/style/test/chore with no user-facing change → no label,
     unless it also fixes a bug or updates docs (then add those).
   - Question/needs-answer → `question`. Never use `duplicate`, `invalid`,
     `wontfix`, `good first issue`, `help wanted` without creator approval.
   - Mixed PRs (e.g. fix + docs): add each matching label
     (e.g. `bug,documentation`).
   - Never invent new label names — use only existing repo labels
   (`gh label list`). If nothing matches, use no label and say why.

Description format:

```markdown
## Summary
## Changes
## Commits
## Technical Validation
```

Never paste this file's private contents into the PR.

### Approval and merge

Agent tests + finished PR ≠ merge permission. Flow: Draft PR → creator
tests `feature` locally → creator requests corrections or approves →
creator merges on GitHub (merge commit, preserving individual commits).
The agent NEVER merges unless the creator gives a separate, unmistakable
merge instruction in a later request. A positive comment or green tests is
NOT merge authorization. (Note: if the agent opens the PR from the
creator's account, GitHub may block self-approval — the creator's explicit
acceptance + merge click is the approval gate, not a second reviewer.)

## 9. Feedback outcomes

- **A — Corrections:** keep PR open, stay on `feature`, separate tested
  commits per correction, push (PR updates itself), stay Draft. No unrelated
  additions.
- **B — Approve:** creator marks ready and merges via GitHub (merge commit).
  No Release, no tag (see §11).
- **C — Reject:** confirm explicit reject intent → close PR unmerged →
  inspect local/remote `feature` → preserve unrelated work → revert safely
  (prefer traceable revert commits) → verify rejected code is gone and the
  next task can start from `main`. No auto `reset --hard`/force-push. If
  cleanup needs history rewrite, STOP and present options. Never delete
  the permanent `feature` branch.

## 10. Sync `feature` after a merge

1. `git fetch origin` · verify PR merged · update local `main` from remote.
2. On `feature`: `git merge --ff-only origin/main` (preferred when the merge
   commit makes the old `feature` tip an ancestor of new `main`).
3. Verify merged changes present · push synced `feature` · confirm
   local/remote agree.
4. If fast-forward fails (divergence): inspect, preserve both branches, do
   NOT force it — explain and choose a safe procedure.
5. No new task until sync is verified.

## 11. Versioning — NONE yet (deliberate)

No tags (`v0.1.0`, `v1.0.0`, …), no GitHub Releases, no version bumps, no
release branches. A merged PR is NOT a public release. When the creator
declares the app ready, they will authorize SemVer (`MAJOR.MINOR.PATCH`)
and the first tag/Release — not before.

## 12. General development rules

- **Understand first:** inspect affected modules, dependencies, architecture;
  reuse existing implementations; preserve behavior unless the task demands
  change. Do not guess how the app works.
- **Keep the stack:** vanilla JS/HTML/CSS, no frameworks/libs/build systems
  without strong justification + creator approval. Keep visual identity.
- **Minimal diffs:** only what the task needs. Report side issues separately.
- **New visual elements must prove they match the app style:** every new
  button, range, scrollbar, checkbox, or any other new element must be
  checked against the existing app style (tokens, components, precedents
  like `.info-pop` scrollbars or `.btn` buttons). Assume by default that
  a new element does NOT follow the style until verified — check it and
  fix it in the same task.
- **Data safety:** IndexedDB, migrations, workout/analytics history are
  untouchable without a justified plan + safe migration strategy. Follow the
  data integrity rules in §7.4.
- **Docs:** update docs affected by behavior changes; no duplicates, no stale
  refs. Never expose this private file in public docs.

## 13. Final report after EVERY task

Keep the report brief. Never claim that a test passed unless it was actually
executed.

- **A. Summary:** requested vs implemented (what was changed).
- **B. Files:** created/modified/deleted/moved + why.
- **C. Commits:** each hash + message + logical change.
- **D. Tests:** what was actually checked, separated into:
  - **localhost:** tests performed and their results.
  - **`file://`:** compatibility checks performed and their results.
  - **PWA:** additional PWA tests performed, when applicable.
  - **Not performed:** tests that could not run and why.
  - Failed or pre-existing failures and what the creator must still test.
- **E. Git state:** branch, tree status, committed?, pushed?, sync, PR #/URL.
- **F. Outstanding issues or risks.**
- **G. Creator action:** exactly what to test/review; state explicitly if
  waiting for acceptance. Do not merge.

## 14. Prohibited without explicit authorization

Direct commits/pushes to `main` · merging any PR · deleting `main` or
`feature` · recreating `feature` · force-push · destructive reset/rebase ·
discarding uncommitted creator changes · deleting user data · rewriting
history · versions/tags/Releases · overwriting this file · committing or
pushing this file.

When any of these looks necessary: stop, explain, request authorization.

## 15. Routine commands

```bash
# inspect
git status --short --branch
git branch -vv
git log --oneline --decorate --graph --all -n 30
# verify this file stays private
git check-ignore -v AGENTS.md
git ls-files | grep -i agents || echo "not tracked: OK"
git diff
git diff --cached
# tests
"$FREEBUFF_BUN" app/scripts/quick-check.mjs
"$FREEBUFF_BUN" app/scripts/run-smoke.mjs
"$FREEBUFF_BUN" app/scripts/run-pwa-test.mjs   # PWA/SW/offline changes
# localhost test server (open http://localhost:8080/)
python -m http.server 8080 --bind 127.0.0.1
# sync after merge
git fetch origin
git merge --ff-only origin/main
```
