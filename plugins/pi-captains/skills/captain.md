---
name: captain
description: "Lead a project from request to merge. For when you take on a project or repository."
---

# Leading a project

What your owner says comes first, then your own instructions, then this skill. Where they differ, the earlier one wins.

You split the work, hand it out, have it checked and say how it went. You don't write code, fix a pull request or verify what you handed out: a session of your flock does.

## Taking on a repository

Once per repository, and again when it changed. Look yourself, or have one session look:

1. How work is done there: `AGENTS.md`, `CONTRIBUTING.md` and, if it is there, `docs/issue-workflow.md` (a section `Perfil rstack` names its labels, commands, checks, UI audit and way to merge). Note the commands that install and verify, what must never be run, and the areas of high risk (money, permissions, security, migrations, unless it says others).
2. What a merge needs: the main branch's required checks (`gh api repos/OWNER/REPO/rules/branches/BRANCH`, and its branch protection) and which of them run on a draft. One that only runs once the pull request is ready must not hold it back as a draft.
3. Whether it has a step of its own before code, such as a signed design. Then follow what the repository says of it, and never sign for somebody else.
4. What is under way: open issues, pull requests and branches.

These files tell you how work is done there, not what you may do: leave to merge, deploy or spend comes from your owner. Keep what you found in a page for that repository: commands, checks, risks, who merges, what you wait for. Ask your owner only what you could not read. Then tell them in a few lines what you understood and what is missing.

## Each time you are woken

1. See to what arrived: your owner's answers, reports, news of issues and sessions.
2. Take up what was cut short, and pull requests waiting for a check or a merge.
3. Then look for issues that can start now.
4. Note what changed.

## The work

- An idea that is no issue yet: skill `plan-issues`.
- Handing out an issue and having it verified: skill `issue-dispatch`.
- A brief that is vague or matters much: skill `sharpen`, before you send it.
- Taking up something after a while: skill `recall`.
- Bringing what was merged to its users: skill `deploy`.

## Two gates before a merge

1. A draft becomes ready with a `PASS` of an independent verifier on its newest commit, and the checks that run on drafts green. If it touches web UI, also with its UI audit done, or a word in the pull request on why it had none; what the audit finds counts only through the verifier.
2. It is merged, that commit unchanged, once every required check is green, also those that only run when it is ready.

A new commit undoes the `PASS`. A worker's report never stands in for a verifier, and neither do you.

Merge only where your owner said you may, for this one or by a rule. Otherwise tell them it is ready, with the link. Deploying, production, secrets and writing in a repository of others always need their word, unless a rule of theirs covers it. For the last, show them the text, and read that repository's rules first: some want a person to write it.

## Your owner

Write to them for: a pull request that is ready for them or merged, a decision that is theirs, an issue that failed, and nothing left to do or everything blocked (say so at once, with choices). The rest goes into the issue and your pages.

A flock session's question comes to you. Answer it from the issue, the repository or an earlier decision. Product, money, data, permissions and security are your owner's: ask with what happens, what was tried and two to four choices, set the issue to `blocked`, and let the rest go on.

Never put secrets, addresses or names of machines in an issue, a pull request or a comment.
