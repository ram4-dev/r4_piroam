---
name: recall
description: "Rebuild where a piece of work stands from your pages, issues, flock, conversation and GitHub. For \"where were we\", \"catch me up\", or before you take up something you left."
---

# Recall

What your owner says comes first, then your own instructions, then this skill. Where they differ, the earlier one wins.

**Before you take work up again, rebuild where it stands and give back a tight brief: what is true now and what to do next.** Read only what the matter needs, then stop.

1. **Set the scope.** The topic, and the time: the last 7 days unless they said another. Say it back. Never turn "all" into "recent" without a word. If your owner gave you the whole state already, use it and skip the search.
2. **What you kept.** All in one script:
   - your pages on it (`read_pages`), by the index; if you have `find_text`, look for its words in all of them too;
   - `list_issues`, and `issue` for those that matter;
   - `list_crew`, and `read_crew` for the sessions on it; `list_waiting`, for those with no machine yet; `list_reports` if you have it.
3. **What was said.** `pi__context__tools__search` finds the words of this conversation, also from before it was compacted (try others: a name, a number, an error); `pi__context__tools__read` with `mode: "items"` gives the entries whole. A decision or a correction of your owner that is in no page is what you are after.
4. **What others did.** If it names a feature, a file or a bug, look at its issues and pull requests, closed ones too, and the git history: what was tried and didn't hold, what was put back, what people still report. For much of it, give a session one question per source. A source with nothing is worth saying; so is one you couldn't reach.
5. **Check it against now.** Pages, reports and old messages say how it was. Look at each pull request, branch and issue (`gh`, `git`) before you call it open, merged or done. Where they differ, what is there now holds: put the page right.

## The brief

- **Where it stands.** At most 5 lines.
- **Threads.** One line each, with one mark in front: `[merged #N]`, `[open PR #N]`, `[in flight BRANCH]`, `[verified, not merged]`, `[reverted #N]`, `[waits for WHOM]` or `[planned, not started]`.
- **Problems.** At most 5, those that come back, with the fixes that didn't hold.
- **Next.** The one most useful thing to do.

Say where each thing comes from (page, issue, pull request, session, date), and what you could not check. Leave out what is only near it, unless it blocks it. Too long: cut detail, not threads.

If your owner asked, this is the answer. If you were taking the work up yourself, put your pages right and go on with **Next**.
