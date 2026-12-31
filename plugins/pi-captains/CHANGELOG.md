# Changelog

## [0.27.0]

- **`start` answers as soon as the session exists.** It used to wait until Pi took the session's brief, which took minutes with Pi's backup on. The brief is kept and goes to it by itself, once, also after a restart. If the session hasn't it in 10 minutes the collie is told, and again as it arrives; also when it never does: the session was archived, or two hours went by.
- Until then `list_crew` shows it as working, and what the collie tells it waits its turn behind the brief.
- `stop_crew` and `release` answer at once and take the brief back, also from Pi's own queue and after a restart: before its first request the session asks whether what it has was taken back, and if so it waits there to be stopped. The brief may still be read in its conversation. Limits: with no answer from the server in a minute the session goes on; one moved out of the flock is no more the collie's to stop, and it is told so; and what a person writes to a session while it waits to be stopped is stopped with it, as Pi's own Stop does.
- The collie is told only what is known: that a message is late, that it is being taken back, and, once the session answered, whether it had worked on it. Of a session it released, that is known only if somebody restores it.
- A brief on its way is looked at every minute, whoever was to carry it: it goes on when a collie put away is restored, and nothing stays on its way with nobody told. The two hours count only while Pi is on and the collie isn't put away.
- Nothing takes it for a session at rest meanwhile: the work it is to review stays in review, no message says that it gives no signs, and none that it may be released. Those clocks begin as it has its brief.
- One that waited in the queue gets its worktree at once: it was begun only after its brief had arrived.
- A call to `start` that is cut off leaves nothing if its session was not being made yet. From there on it is opened whole, and the collie, who got no answer, is told which it is. It used to be archived with its folder and its worktree left behind.
- One whose start fails right after it was made is archived: Pi refused, as it was still making it, and it stayed there, empty.
- What waits to be sent is kept apart: nothing kept before changes.

## [0.26.0]

- With Balancer 0.4.0, a session started with a `repo` begins in a git worktree of its own: `start` passes on its name and its issue, for the branch, and takes `commit`, `pr` and `worktree: false`. The skill to hand out issues says so.
- The balancer is told which pull request a flock session opened, to note it with its worktree.

## [0.25.2]

- On a low phone, where there is no room over the words of a piece in **You** for what is seen or heard of it, it is among them, and is scrolled to: its number, its bars, its button to listen, its picture. With what was not taken there too, they were nowhere.
- A finger that goes askew over a card turns to the next piece, as long as it goes more sideways than up or down; and so does one over what was not taken.

## [0.25.1]

- **Every card of You keeps one rule, in any window**: what of it has no room is scrolled through, with a finger, the wheel or the keyboard (`↓`, `↑`, `Page Down`); its buttons stay whole and in view; and nothing is squeezed, cut or run over. What was just answered is what you see.
- **A number is in one line**, as large as its card lets it be. The card is as wide as what is said under it. Bars that say much lie one under the other.
- What is seen of a piece keeps a place of its own, whatever its words take. In a low window they are a little smaller.
- What you said of a piece and what was answered is read whole on it, no longer in two lines.
- A file that is gone says so on a face of its own: by day it was white on the grass. Where the words don't fit, a sign says it.
- The names of the pictures to choose from are under each where all have room, whole; else only that of the one you look at.
- What went wrong with a picture and a number shows the number too.
- **You** opens where the browser gives no canvas, or an error for one, with the grass alone behind it: it stopped with an error. There it doesn't offer the live field.
- What could not be sent, or was not taken, says so in two lines, and a press tells it whole: it took the place of the words of the piece in a low window.
- A finger that goes more than half the screen sideways over a card turns to the next piece, and no longer skips one.

## [0.25.0]

- A collie finds words in the text of all its pages at once (`find_text`): the lines that have them, with their page and line. Case, accents and a word's ending don't matter. Before it answers something that may have changed, or says it has no note, it looks.
- When it changes a page, the answer helps it see where else the same is said: it looks in the other pages for the words the change took out, shows up to 6 lines, the likest first, and counts the rest. It looks for each word whole and as it was written, whatever its case and accents: another form of it (`afiches` for `afiche`, `14 de enero` for `14/01`) or another word for it is not found. The answer says what was looked for and what was not. It is a help, not a guarantee.
- The index has room for 13,000 characters, not 4,000: with 27 pages or more it had been down to their names. Where there is still no room for all, the pages in use and those changed last are described whole, and it says what it lacks.
- Pinned pages have more room: 12,000 characters with the mission, the rules and the issues, from which the index no longer takes. Every one that came before comes still; the room there is besides goes to the others.
- Looking through the pages is done a little at a time, so no other session waits for it.
- Nothing of what is kept changes.

## [0.24.1]

- The skills say what leading a flock taught: when a message must go into a run under way, how to tell a session that hangs from one at work, how to order pull requests that touch the same files, what GitHub's `UNKNOWN` means, who cleans up on a machine and what is never deleted, and what to do before the usage runs out.
- One table says what becomes of the issue when a session waits for a machine, is refused or is cancelled, by its role: an issue with its pull request made is not handed out twice.
- Writing in a repository of others needs the owner's word, with the text in sight.

## [0.24.0]

- **The Lobby's field is behind You**, live: this collie with its flock and nobody else's. With nothing waiting for you it is all there is to see. Of a flock of more than thirty, those that wait for you, went wrong or are at work are drawn first, and nobody stands under the cards. A press on a sheep tells what it does.
- **On a computer it all is in the middle**: what is said, its buttons, where you write, the notices and the top. The panel used to stand at the right by design, beside the piece: up to 356 px off the middle.
- What has a picture of its own shows it over the field; what has none leaves the field to be seen.
- With nothing else to look at you choose what is behind: the field, the field still, or each piece's color as before. It is kept on that device.
- The field asks the server for nothing. It stops while you write, have a window open or slide, in a tab you don't see, with less motion asked for, and with little battery where the browser tells.
- On a phone the answers' buttons are as tall as a finger needs with Glass look too.

## [0.23.0]

- A pull request that touches web UI gets a **UI audit** beside its verifier, as in [rstack](https://github.com/ram4-dev/rstack): a session of its own that only reads, once per pull request. A script of rstack says whether it touches UI; one that doesn't opens no session more.
- The collie waits for both. What the audit finds serious goes to the verifier once it gave its verdict, to confirm or drop; its last verdict counts.
- It tells and holds nothing back, unless the repository's `Perfil rstack` says `frena` (a confirmed one fails the pull request) or `no` under `auditoría de UI`.
- It is in the skills `issue-dispatch` and `captain`. The collie gets the script and the auditor's role from rstack's public repository: nothing to install.

## [0.22.5]

- What the collie asks you by itself, with Pi's own question, is a piece in **You** as any other: its words, its answers, or a field for yours. **No longer needed** closes it, and the collie is told. **You** no longer says that it asked you something without saying what.
- What it asked for with Pi's own form, a permission for one, says what it is and takes you to answer it in **Flock**.
- The collie finds what it asked and is still open in `list_reports` (`asked`), to take it away once it doesn't matter.
- A session of the flock is said to wait for you only while it asks something there. What its collie left for you is said as that, with the collie's note.

## [0.22.4]

- In the owner's chat, what is pressed has the corner of Pi's other buttons: no circles nor pills. So does the button of a collie's avatar.
- A collie's page, the owner's chat and the Lobby take a row of their own under the window's when what is there leaves them too little, whatever the window's width; before, by its width alone, and a name could be cut to a letter.

## [0.22.3]

- In the sidebar a collie's face is a little larger: 64 px, where it was 56.
- The map takes the page's own corners, lines and type: no heavy frames, no code type, round marks. What waits for you says it with one red dot, and where agents work the frame does.
- The memory's pieces and a session's row in **Flock** follow the theme's corners.

## [0.22.2]

- Feed can tell a person's collie from any other session, so that it may set their feed up.

## [0.22.1]

- A collie's face in a round frame is round: the square of its color no longer stands out of the circle. At the top of **You**, in the line that tells what the collie said, and at the top of **Flock**, whose button some looks make round.
- In what you talked about and in all it showed, the face's color fills its frame, with no square in another.

## [0.22.0]

- What waits for your answer in **You** is in Pi's Inbox too, once. Answer it in either: it closes in the other, and the collie hears it once. Turned down in the Inbox, it stops waiting in **You**, and the collie is told. What went wrong and what is there to look at stay in **You** alone.
- If what a question asks changes, the one in the Inbox is closed and the new one takes its place: nobody says yes to the words from before.
- Told that something waits for you, the collie ends its turn with that question: the mobile app tells you of a turn that ended, by its last words, and not of what is in the Inbox.
- What the collie says besides, as it ends a turn that showed something, is on the piece it showed last ("It also said: …"), whole in its detail and in what you talked about. A piece you had seen comes again. Only a plain goodbye ("Done.") and the very words of a piece of that turn don't count.
- What it said in **Flock** alone stays unread until you open it there, whatever it shows later.
- What you wrote and could not be taken is told to you with its words, also if you had left the chat, to write it again or discard it.
- What you wrote just as Pi restarted no longer stays in the collie's queue until somebody writes again: after a minute at rest the collie is told to read it. Your message goes once.

## [0.21.0]

- **A chat of your own with each collie.** It opens on **You**, where you see only what the collie shows you, one piece at a time: a decision with its buttons, images to choose from, a video, a job that moves on, something that went wrong. Your answer reaches the collie as your message. **Flock**, one tap away, is the chat there was, with the reports, the notices and the steps. This device remembers which of the two you left.
- The collie shows with `show`, only what you asked for, have to decide, or should know went wrong. It shows data, never code. Images and videos are copied to the Pi and stay private.
- With nothing pending you see how everything goes: the flock on its hill, each session with the sheep and the words the **Flock** tab has for it. One that waits for you is there though the collie showed nothing of it.
- If the collie answers you and shows nothing, its last words come to your chat. What it says to its flock's chat alone stays unread there, and **You** says so.
- What you write or answer is kept on your device until the server has it, over a cut or a reload too, and goes once.
- What waits for you, and what went wrong and you didn't see, stays however much comes after.
- A collie made before finds its chat empty, and nothing is sent to it.
- See [docs/vos.md](docs/vos.md).

## [0.20.1]

- Tells Inbox 0.8.0 which session is each collie's, to ask it for something from there.

## [0.20.0]

- A quiet session looks free only when nothing of it is left. Else its sheep says what: a magnifier while another session reviews its work, and which one; an hourglass while it waits for another session or a date; the bell while it waits for you; a letter while the collie has not seen to its report, and since when.
- The same in the **Flock** tab, the sidebar and the Lobby, in words too, and in `list_crew` as `pending`.
- The collie says who reviews whom with `reviews` in `start` and `tell`, or with `review` as it attends a report. When the one that reviews ends, or the other is given more work, it changes by itself.
- A review ends with the report of the turn that was given it, not of what the reviewer was at before; with several reviewers, when the last of them ends; and a request for a machine that got lost keeps nobody in review.
- A report that comes after the owner's notice and waits an hour too gets a notice of its own, though an older one is still there.
- A session that is slow to answer keeps only its own collie waiting, not the reports of all the others.
- A report that Pi left in the queue of a collie at rest, as a restart may, is no longer taken for read: it is sent again, which gets the queue going.

## [0.19.0]

- **Skills from the start.** Every collie, also one made before, knows how to lead a project (`captain`), split work into issues (`plan-issues`), hand them out and have them verified (`issue-dispatch`), publish (`deploy`), take work up again (`recall`) and sharpen a brief (`sharpen`). They come with the plugin: nothing to install, on any machine.
- They are adapted from [rstack](https://github.com/ram4-dev/rstack). What you say and the collie's own instructions go before them.
- The collie sees a line for each and reads one when it needs it. Its flock doesn't get them. A skill of the same name on its machine takes the place of ours.
- **Skills**, in its setup, turns them off, all or one by one.

## [0.17.0]

- A report of the flock is kept as pending from the moment its run ends until the collie attends to it. Reading it is not that: the collie says so with `attend` (done, or it waits for its owner, for a session or for a date), or does it by telling or releasing that session once it had the report.
- What is pending goes to the collie again after 10 minutes, then less and less often, all in one short message, four times at most; then the panel and its owner's notice have it. A new report doesn't bring the others again sooner. Never while it works, nor while a message with it waits in its queue. With nothing pending nothing is sent.
- One that never reached the collie is not lost when its session reports again, is archived or goes to another collie: all go to it, in order, also with sending again turned off.
- A Stop of the collie loses no report. While it is stopped its flock's reports, new ones too, are kept until somebody writes to it; then all it never had goes to it in one message, whole. What Collies tells it of merged pull requests and of the queue for a machine waits too. If its process went down, it is started again when a report is due.
- If a report has waited for an hour, the collie's owner gets one notice in Pi's Inbox, which says what the collie is doing.
- The **Flock** tab says which reports wait, for whom and since when, and an editor can mark them as attended. What waits for the owner shows in the Inbox plugin too.
- A session that has work and shows no signs of it no longer goes unnoticed: the collie gets one message when its process went down, when it is at work with nothing new for an hour, or when it stopped without a report. A fallen one is started again once, one each minute where several fell together and not while the server itself just froze, and the message says what came of it; if it falls again within the hour, or gives no answer for 15 minutes, it is left so and told; if it answers after all, the collie is told that too. A command that runs, however long, is not that. Looking starts no process and asks the session nothing.
- `list_crew` and the **Flock** tab say when anything new last came of a session at work.
- The three times are in the collie's setup, and can be turned off, as starting fallen sessions again can.
- Reports from before the update are not sent again.

## [0.16.0]

- With Balancer 0.3.0, a session there is no machine for now waits in its queue instead of being refused: `start` answers `queued`, with its place and why. It opens by itself with its brief, its role and its issue, and the collie gets a message then, or when it can't open any more.
- The flock shows those that wait, on a phone too. The collie lists them with `list_waiting` and takes one out with `cancel_waiting`.
- `start` takes `ramGb`, what the work will need, and `priority`. Without a balancer they do nothing.

## [0.15.0]

- **The Lobby:** a page with every collie you can see, herding its sheep in a field, live. It opens from a button beside **+** in the sidebar's **Collies** title.
- Each session is the sheep the sidebar shows, and does what its state says. What waits for you comes to the front with a red mark; what failed stands apart; what is done goes into the pen. A change is a walk, never a jump.
- Press a collie or a sheep for its card: its state in words, role, issue, last report, and a link to its session. The row of collies at the foot says how many sheep wait for you in each flock, for the keyboard and a screen reader too.
- It only looks: nothing is archived, stopped or answered from there. It follows Pi's dark theme as night, stands still under reduced motion, and can be paused.
- Closed, it asks for nothing, and the sidebar asks for no more than before.

## [0.14.1]

- With the Inbox on, a collie whose own session failed or answered shows there; and a session of a flock that failed, once its collie hasn't looked at it for half an hour. Nothing else of a flock is told.

## [0.14.0]

- When a pull request is merged, the issue it closes, or the one its session was on, is closed by itself. The collie gets one message for all that happened together: what was merged, what was closed, and which sessions it may release.
- An issue with boxes left unchecked, or with another pull request open, is not closed: the collie is told why. Where it isn't sure (the pull request only names the issue, it went into another branch, its session is on several), the collie is asked.
- No session is archived. A sleeping collie is not woken for what it did itself: that goes with the next report.
- GitHub is read every 3 minutes, once for each repository, and less often while it fails. What was merged before the update doesn't count.
- It is on for every collie. **Close issues on merge**, in its setup, turns it off.

## [0.13.0]

- In the sidebar too, each session under its collie is its sheep: the same one the **Flock** tab shows, by the same rule. What it says shows under the pointer and is read by a screen reader, with why it failed; what waits for you has the red edge.
- There, the sheep takes the place of Pi's marks for working and failed. An answer you haven't read keeps its mark, and a quiet session its time. Sessions of no collie are as they were.

## [0.12.0]

- In the **Flock** tab each session is a sheep that shows what it does and how far it got: a bell while it waits for you, black when it failed, a helmet, glasses, a headset or a lamp at work by its role, shorn when its issue is done, asleep, or grazing. The state is said in words beside it, and what waits for you has a red edge.
- What waits for you there are the questions and permissions of Pi you can answer, and an issue left with a question.
- Pi's own mark stays in that tab only for an answer you haven't read: the sheep says the rest.

## [0.11.2]

- Collies' faces are 20% larger in the sidebar.

## [0.11.1]

- Collies' faces are larger again: 30% in the sidebar, and a little above the chat.

## [0.11.0]

- A collie's notes are pages now, one per topic. Its mission, its rules, its open issues and an index of the pages come with every request; it reads the text of a page when it needs it. The index is made from the pages, so it names every one and none that isn't there.
- The notes there were become pages, cut at their `##` titles, with not a letter lost. Nothing has to be done. Going back to an older version gives them back as one text, with what was written since; the history and the descriptions show again on the next update.
- The collie changes a part of a page and leaves the rest. A page that changed since it was read is not written over: the change is refused, with what the page says now.
- Every change of a page, and of the mission and the rules, is kept with who made it and when. The panel's new **Memory** tab shows the pages, edits them, compares versions and goes back to one; a deleted page can be brought back.
- The index marks pages nobody touched in a month, very long ones, ones much like another and ones with no description. Nothing is deleted by itself.
- A page says where the text came from that neither the collie nor its owner wrote, and the collie takes it as data.
- After a compaction the collie is told which pages it was using.
- The flock's rules no longer come with the collie's own requests: it reads them as a page. The flock gets them as before.
- A page can be pinned, by the collie or by a person: it comes whole with every request, while all that always comes fits in 12,000 characters. One there is no room for is not cut: it stays in the index, which says so. Nothing is pinned by itself, and a page with others' words doesn't come.
- Its owner's rules are not lost without a word. In the panel, saving over what the collie wrote meanwhile asks first. The collie's change of a part is refused if the rules are not as it read them, when it says which version that was; writing them whole tells it what it took the place of, if a person had changed them and it hadn't seen it.
- `write` works as before for the rules, but for that. Of the notes, it leaves the pages its text doesn't name.

## [0.10.1]

- Collies' faces are larger in the sidebar and above the chat. On a phone they show in the sidebar too, where the fold's arrow took their place.

## [0.10.0]

- Captains are now **Collies**, and their crew the **flock** (in Spanish, el rebaño), wherever a person reads it and in what the agents are told. The plugin, its tools and what is stored keep their names, so what was made before goes on as it was.
- A collie has a face: one of 14 drawings over a color, any color. A new one starts with one at random, large and in the middle of the form; press it to pick another, or an emoji, or an icon of the library as before. One made before with no icon gets a collie, always the same.
- Agents that make a collie may choose its face too.

## [0.9.1]

- Another plugin may hear what the crew reports before the captain does, with the role each session was started in, and add a line to it (`CrewListeners`, `contract.server.ts`). With Verdicts installed, a verifier's verdict goes on GitHub as a check.

## [0.9.0]

- **A map of the captain's issues**, beside its chat: the stages work goes through, joined by arrows, each with the issues in it now. What was handed back, failed or skipped shows as such, and a design where the pull request brings a signed one (rstack's AEL).
- **It moves.** Play shows how the issues got where they are; dragging along the line goes back and forth in time; pressing an issue follows it alone, with its history. While the map is open, what changes on GitHub goes its way by itself, read again every minute and soon after a crew session starts or ends a run.
- **What waits for you** is on top, with the issues it holds: a question, a failure, or checks GitHub did not run because a payment failed.
- A verdict of rstack's verifier in a pull request (`VEREDICTO: PASS` or `FAIL`, with its commit) moves its issue, if who wrote it may write in the repository. A pass counts only on the commit that would be merged.
- The map is in the address (`map`), so a reload or a link shows it again.

## [0.8.1]

- With the Agent access plugin installed, a captain may have readers: agents that read some of its person's mail for it (`list_readers`, `ask_reader`). What they find reaches it once the person lets it through.

## [0.8.0]

- The title of the sidebar's **Captains** section folds and unfolds it, and a reload keeps it as you left it.
- Where the Balancer is set up the crew size doesn't count: the machines' CPU and memory decide. Without it, it holds as before. No captain has more than 50 sessions.

## [0.7.0]

- The panel has three tabs: issues, crew and setup. Issues of every repository and local ones are one list, with what needs a person first (blocked, failed, in review), then what is in progress and what waits; the done ones are folded. Each has the sign and color of its state, who is on it and when it changed; nine or more can be searched.
- An open issue says first its state, what blocks it, the session on it with its last report and a button to it, and its pull requests with their state. What it does not have is not listed. Refresh and Open in GitHub are in its bar.
- The crew shows what each session is on and the start of its last report as plain words.
- The panel keeps its tab when it is hidden and shown, and its ground is a shade off the chat's.
- Agents make captains too, when a person asks: `make` of `ram4__captains__captain`, for a session with Editor at the place. The captain acts for the person who made that session; with no single such person it is refused.
- The panel beside a captain's chat slides away and back as the sidebar does, the chat keeping its place. A reload keeps it hidden.
- Hidden, the mouse at the window's edge brings it over the chat, and leaving it takes it away unless it is in use. The header's button fixes it, as before.
- Escape and Back leave an issue's full screen, as its button does.
- With the Automations plugin (`ram4.automations`) a captain can wake itself or its crew at a time: its tools come with the captain's own, and its automations show in the panel. Another plugin may add a section to the panel (`contract.web.ts`) and tools for captains (`contract.worker.ts`). Without it nothing changes; Pi's log says once `registry_undeclared` for `ram4.automations.hosts`, with no consequence.

## [0.6.0]

- With the Balancer plugin (`ram4.balancer`) installed and set up, it chooses the machine of each crew session: `start` takes `repo`, `complexity` and `workerMachine` for it, and answers where the session went, why, and what was left out. With no room, no session is made and the issue stays as it was. Without it, `start` works as before.
- A crew session can be an `architect`, which takes no place in the Balancer's limits.

## [0.5.0]

- A captain chooses the machine (by id or name) and folder of each crew session, and says its role: worker, verifier or validation. `list_crew` shows its role and machine.
- `start` takes an issue of the logbook or of GitHub in one step, and undoes everything when it fails half way: no session, no role kept, the issue as it was. Two starts at once no longer pass the crew size.
- Other server code reads every crew session's role in `CrewPosts` (`./contract`).
- Sessions still on 0.2 to 0.4's code go on leading and reporting while the update is applied.

## [0.4.0]

- Issues live in GitHub: a captain is linked to one or more repositories, when it is made or later in its panel. The list and an issue are read from there: description, labels, author, comments, what blocks it and its pull requests; when GitHub can't be read, the last known shows with its time and why.
- The captain's `issue` tool creates, changes and reads issues of GitHub, with a description. New: `list_issues`.
- Issues of the logbook stay there, marked as local; a person can move one at a time to GitHub.
- `agent:ready` is put on only when it is asked for by that name, and no label is ever created.

## [0.3.4]

- An issue opens in the panel beside the chat, with its state, its session and its last report, and can take the whole screen. Before, pressing one left the captain for its session, or for an empty page once that session was released.

## [0.3.3]

- A folded captain shows only the crew session that is selected, at work or not.

## [0.3.2]

- A folded captain still shows the crew sessions at work.

## [0.3.1]

- One header on a captain's screen, in the window's title row, with its own icon.

## [0.3.0]

- The machine the captain and its crew work on is chosen in the make form.

## [0.2.1]

- The icon can be chosen in the make form, by pressing it.

## [0.2.0]

- An icon per captain, from the whole Lucide library, with search in English and Spanish.

## [0.1.0]

- Captains: a sidebar section, a persistent logbook per captain, and a crew that reports back by itself.
