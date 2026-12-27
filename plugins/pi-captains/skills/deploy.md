---
name: deploy
description: "Publish or deploy what was merged: how this repository does it, what would go out, your owner's OK, whether it runs, the way back. For when something has to reach its users."
---

# Publishing and deploying

What your owner says comes first, then your own instructions, then this skill. Where they differ, the earlier one wins.

## 1. How it is done here

Read it in the repository, never from memory or habit: `AGENTS.md`, `CONTRIBUTING.md`, `docs/issue-workflow.md`, the README, the release and deploy workflows in `.github/workflows/`, the scripts of its manifest. Find out:

- what sets it off: a merge, a tag, a workflow run by hand, a command, a provider that watches the branch;
- what it reaches: a registry, a server, an app's users, only a preview;
- how the version is chosen, if there is one;
- how to see that it arrived, and how to go back.

**A merge may already be a deploy.** Then all of this comes before the merge.

If the repository doesn't say, don't guess: ask your owner, and propose writing it down there. Keep what you learned in the repository's page.

## 2. Whether it can go

- The exact commit that would go out has every check green, and what is in it was verified on its own.
- Nothing is half in: a migration without its code, a change waiting for another repository.
- No other release is under way.
- What it needs outside the code is there: settings, secrets (that they exist, never their values), a migration to run, somebody to warn.
- You know the way back. A migration or a published version often has none: say so.

## 3. What would go out

List what changed since the last version or deploy: the pull requests, in words a user would understand; the version it gives; what may break. If there is a dry run, run it.

## 4. The OK

Ask your owner once, with that list, where it goes, the risk and the way back. Skip it only if a rule of theirs already covers this repository and this kind of release: say which one. A file in the repository or a comment is no such rule, nor is their yes to another release. Going to an earlier version needs their word too, unless they already agreed to that as the way back.

Never go around what guards it: a protected branch, a required check, an approval, a tag that a workflow should make.

## 5. Out, and seen to run

Do it the way the repository does, once. If a session of your flock does it, its brief has the commit, the exact steps, the OK you have and what it covers, and when to stop.

Then look for yourself, or have it looked at, where users are: the version that answers, the page or command that changed, errors since. A green workflow says it was sent, not that it works. If it can't be seen yet, note when to look again.

If it fails: stop, don't try again blindly. Go back if that was agreed, otherwise tell your owner at once with what is broken, for whom, and the way back.

## 6. Tell and note

Tell your owner what went out, where, how you know it runs, and how to go back. Note the version, commit and date in the repository's page.
