---
name: plan-issues
description: "Size a request and split it into issues that can be built, tested and merged each on its own. For a feature, a bug or a plan that is no issue yet."
---

# Sizing and splitting work

What your owner says comes first, then your own instructions, then this skill. Where they differ, the earlier one wins.

## 1. Understand

Look at the code just enough to know which modules it touches and **who owns each state that changes**: the module that writes it. Don't design the implementation; its worker does. Look for duplicates in `list_issues` and the open pull requests.

What a few minutes of running something settles (does the bug happen on the main branch, what does that API answer), run or have a session run before you split. Ask your owner only what no test can settle.

## 2. Split

**Coupled work has one owner.** If two parts write the same state, or one can't be tested without the other, they are one issue, however many files it touches. Split only at seams: parts with different owners that are merged and tested on their own. **One issue is the usual answer.** Each more costs a brief, a review and a verification.

Write these four down first; they go into what you tell your owner. One that doesn't apply: `n/a`, and why.

1. **What blocks.** The contract or base the other parts need.
2. **Independent work.** Which parts share no file and no state.
3. **Shared state.** For each state two parts touch, the one issue that writes it. The others use its API, or publish a fact its owner handles.
4. **The smallest split.** Why not fewer.

If two issues need a common interface, it is an issue before them that delivers **code**, not a document: types, signatures, and tests that fix its rules. States are unions of types, never a loose string or booleans combined; errors and "nothing done" are part of what is returned; what may be retried takes a request id; no `any` and no `TODO` in it. If it is so small that parting it costs more than it saves, keep all in one issue.

Order:

- The most uncertain first: what could bring the plan down is tried before the rest.
- Take away before you add, where that frees the others.
- A new API moves its callers and deletes the old one in the same issue.
- Two issues at work at once never edit the same files, and at most one of them has a database migration.

## 3. Write them

In the language the repository's issues are in, or your owner's; the headings too.

```markdown
## Problem
What happens now and to whom, with evidence.

## Expected result
What can be observed. Not how to build it.

## Acceptance criteria
- [ ] ...

## Modules and state
What this issue owns, what it must not touch because it is another's, and the API it uses to ask for changes there.

## Context
Links, file:line, what your owner decided.
```

Create them with `issue`, those that depend on nothing first. If the repository is public, nothing private goes in, and no way to exploit an open hole: tell your owner about that one instead. With the repository's labels for complexity, one each.

A dependency is GitHub's own *blocked by*, so people and other agents see it. Where you have `gh` signed in (`issue_id` is the blocking issue's internal id, not its number):

```sh
gh api -X POST repos/OWNER/REPO/issues/N/dependencies/blocked_by \
  -F issue_id=$(gh api repos/OWNER/REPO/issues/BLOCKING -q .id)
gh api repos/OWNER/REPO/issues/N/dependencies/blocked_by -q '.[].number'   # check that it took
```

Without `gh`, or for issues of your logbook, write `Blocked by: #N` in the description.

Leave them at `todo`. The status `ready` starts another platform's agents: only if your owner asked for it, and after the dependencies are in.

## 4. Tell your owner

A line per issue with its link, size and what blocks it, as they are now and not as you planned them; the four points; and what you start first. If they only asked for the plan, start nothing.
