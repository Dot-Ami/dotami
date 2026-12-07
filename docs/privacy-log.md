# Privacy log — what each version keeps, sends, ships and asks

This is the running record DotAmi's privacy policy and terms of use will be written from. It is
**not** a privacy policy: there isn't one yet (see *Still open* below). Each version gets a
section that says, in plain words and with a link to the code or document that proves it:

- **What DotAmi keeps, and where** — database tables, files, browser storage.
- **What leaves the computer, and to whom** — every request out, and what the other side sees.
- **Packages that ship** — and whether each can reach the network.
- **New powers or permissions** — what the app can now do on the computer.
- **What the person must agree to** — every prompt, warning and click that stands between the
  person and something happening.
- **How to remove it** — and, said plainly, what can't be removed yet.
- **What the policy will need to say** — the sentences a policy writer must not miss.

The live list of what DotAmi keeps is [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts),
which the *What DotAmi knows about you* page (`/your-data`) is drawn from and which
[`tests/privacy-inventory.spec.ts`](../tests/privacy-inventory.spec.ts) keeps honest. This log is
the history of that list, plus what the list doesn't cover (developer tools, installers, what the
person is asked).

## How this log is kept

- **Every pull request that changes what DotAmi keeps, sends, ships or asks** adds a line under
  [Unreleased], under the heading it belongs to, with a link to the code.
- **The release pull request** (the one that bumps `version` in `package.json`) turns [Unreleased]
  into that version's section, dated, and starts a new empty [Unreleased].
  [`tests/privacy-log.spec.ts`](../tests/privacy-log.spec.ts) fails while `package.json`'s version,
  or any version in [`CHANGELOG.md`](../CHANGELOG.md), has no section here, and while a section
  lacks one of the seven parts above or leaves one empty.
- **A pre-release** (`0.2.2-dev.1`) is shipped to the people who opt into pre-releases, so it gets
  its own full section too, listed below the final version of the same number once that ships.
- **Facts only.** Every line is something the code or a dated document shows. Where nobody has
  checked, the line says *not checked*. Nothing here is a promise about a future version.

---

## [Unreleased]

### What DotAmi keeps, and where

- **A layout for saving one idea as a file of its own is written, and nothing uses it yet (story S2.5.51, pull request
  2; the maintainer's picks of 2026-11-29).** Asks: nothing. Keeps: nothing new. Sends: nothing. No screen, menu or
  route calls the code, so no file is made; this records the rules the later Save and Open will keep, for the privacy
  policy to be written from. A `.dotami-idea` file holds one idea's own answers (its words, numbers, progress, figures,
  watched businesses unless unticked, and the sentence typed for it), never a key, another idea or a link to one, a
  setting, the person's other statements, or expense records and receipts (it says only how many it left out). It is
  always locked with a passphrase the person chooses, so DotAmi stores no passphrase and can't recover one; its
  readable header holds none of the person's words. DotAmi won't know where a saved file goes, so it can't delete it
  (the screens will say so). The ideas folder, its setting and the entry under "Files you save yourself" come with the
  pull requests that build them. Review: [idea-files.md](architecture/idea-files.md) § 7.
- **Pick a future reads the sentence you typed for words about closing, pausing or selling a business, or being
  behind on filings, and quotes them back to you (2026-11-11, the maintainer's pick).** Asks: nothing new. Keeps:
  nothing new. Sends: nothing. On the typed way's last screen the page looks in the sentence it already holds in the
  window's memory for a short, fixed list of English phrases
  ([`lib/front-door/situation-words.ts`](../lib/front-door/situation-words.ts); a list, not a model), each time the
  screen draws. What it finds shows in one line, *You wrote “…”. None is written yet for closing, pausing or selling
  a business, or for catching up on filings.* The words found are not kept, not sent to DotAmi's server or anywhere
  else, not added to *What DotAmi knows about you*, and change no card, order or road. Until now this screen's
  design said DotAmi doesn't read your words to guess the kind of idea
  ([03-road-match.md](ui-spec/futures/03-road-match.md), case D, says what changed and what it never does).
- **Export is built in the page, from what Your plan shows (2026-10-23, pre-release fix).** Asks: nothing new.
  Keeps: nothing new. Until now the cockpit's **Export** sent the idea's map answers and the road to DotAmi's own
  server on this computer (`POST /api/playbook`), which answered with the tax map's catalog stages. Now the
  panel builds the markdown in the page itself from what the cockpit already read (`lib/playbook/road-export.ts`),
  and nothing is sent for it, to DotAmi's server or off the computer. What it holds: what Your plan shows for the
  idea (your words typed for it and your newest destination, your agreed yearly income, the road and the endings
  picked, in Alberta your area and economic region as picked, the four gauges with your pick of job, your savings
  and your month, your step statuses and ticks, your skill marks, your agreed cost quotes, and *What you've told
  DotAmi*), and, as the old Export did, the idea's answers to the map: its name, kind, province, first- and
  third-year revenue estimates (or *not said*), structure, employment status and the hire-first answer (corrected
  2026-10-24 by a blind review: this line named only what Your plan shows). So the line of 2026-10-22 below that Export
  "doesn't carry" the area and region is no longer true: it carries them, as Your plan does. It stays on screen
  until you press **Copy markdown** (your clipboard) or **Save as .md** (a file where you choose, *Files you save
  yourself* in [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)). The route `/api/playbook` still
  answers, unchanged, but no page calls it any more.
- **Nothing about you sits in the window's storage any more (2026-10-24, the pre-release review and the
  maintainer's rule; Your destination's answers since 2026-10-23).** Where it was, on this computer only and
  sent nowhere: the tab's `sessionStorage` held the intake in progress under `dotami-journey-v3` (the sentence
  typed on the front door, the kinds of work, province or territory, employment and the words typed under
  *Other…*, revenue estimates, the idea's name) and the idea open on the map with its answers, a future picked on
  *Pick a future* included, with its place; from 2026-10-12 to 2026-10-23 also your answers on Your destination.
  It lasted until the tab closed; after Delete → *Your statements* the sentence stayed in it, marked never to be
  sent again. `dotami-person-unsaved` held a statement that couldn't be saved, until the tab closed.
  `localStorage` held up to 20 job descriptions typed under *Other…* (`dotami-employment-suggestions`) with no
  end date, read again at each launch of the desktop app since 0.4.1. Delete reached none of the three. Now
  DotAmi reads and writes none of them. The journey is held in the window's memory only
  ([`lib/journey/held-journey.ts`](../lib/journey/held-journey.ts), through
  [`components/shared/journey-provider.tsx`](../components/shared/journey-provider.tsx)): moving between
  DotAmi's pages keeps it, Mara's example and back included, and a reload, a new window, or the desktop app's Go
  menu or Help → Licences (each opens its page with `loadURL`) starts it afresh. What you answer is kept in the data file where it already was: your destination words
  and agreed income as soon as you give them, the sentence and the goal chips with the idea's first save,
  business-or-career and the place with the future you pick, and every change on the map by its autosave (sent at
  once when you leave the cockpit before its pause ends, and sent again when you open the idea again in the same
  window after a save that didn't go through; a review of 2026-10-24, until which leaving cancelled it). A
  statement that couldn't be saved stays in its box, said not kept, with *Keep this* to try again. The box under
  *Other…* offers no earlier descriptions; what is typed there was never kept with the idea, and still isn't
  (whether to keep it or remove the box is the maintainer's later call, docs/task-list.md). The window's storage
  now holds only how you left the cockpit (`dotami-cockpit-folds`), as before. When one of the journey's pages
  opens (every page but Mara's example), it removes the three old keys where an older copy left them, without
  reading them ([`lib/journey/window-storage.ts`](../lib/journey/window-storage.ts)
  `removeRetiredWindowStorage`). In the desktop app, a launch on another address (the usual one taken) can't
  reach the copy kept for the usual address, which goes at the next launch there. Not checked: whether the
  browser's own files on disk still hold removed values until it rewrites them. Delete takes from the window's
  memory what it takes from the data file: the sentence (with its copies) and the destination words with *Your
  statements*, the income with *The yearly income you said you want*, and everything with *Your ideas*
  ([`components/your-data/delete-menu.tsx`](../components/your-data/delete-menu.tsx), `intakeAfterDelete`).
  *What DotAmi knows about you* lists one key under the window's own storage
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `WINDOW_STORAGE`; the three old keys are in
  `RETIRED_WINDOW_STORAGE`), and [`tests/privacy-inventory.spec.ts`](../tests/privacy-inventory.spec.ts) fails
  on any other key read or written. No table, column or migration.

- **The readout API gives your own mark on each of today's map steps, and no longer the map's worked-out lists
  (2026-10-24, the maintainer's decision 3).** `GET /api/readout` now answers, for each stage, your own status on
  it (doing, done, not for me, or none) from `StepProgress`, which `GET /api/futures/<id>` already answers to the
  same programs on this computer. It no longer gives the map's list names (each stage's `status`, and
  `completedNodeIds` and `activeNodeIds` in the idea), which said *complete* and *active* of two stages on every
  idea though the person said nothing of the kind. Nothing new is kept and nothing leaves the computer
  ([`lib/readout/nodes.ts`](../lib/readout/nodes.ts)).

- **Changing your place on a saved idea changes that idea (2026-10-23, S2.5.33's bug 33a).** Asks: *Which
  province or territory are you in?*, from *Change* on *You told us your place is …* in the cockpit's *What
  you've told DotAmi*, the thirteen provinces and territories in a drop-down, opened on the idea's own place.
  Keeps: the new place on the same idea (`Venture.province`), saved the way the cockpit saves every answer kept
  with the map (`POST /api/scenario/save`), on this computer; nothing leaves it. Until this change the same
  Change opened the intake, whose save is always a new idea, so a second idea was kept and the first kept the
  old place. After a move out of Alberta the area and economic region picked there stay in the file (a later
  history of places reads them, the maintainer's call a-call-9) but are shown nowhere, not on Your plan and not
  in About this job ([`lib/futures/future.ts`](../lib/futures/future.ts) `readFuture`;
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts), *Your area*, *Your economic region*). Removed with
  *Your ideas* on What DotAmi knows about you, as before. Since the pull request's second review (2026-10-24): a
  tick on a *done when* line the idea's new place leaves out (it rests on another province's page) stays kept with
  the idea, where a save of that step's ticks from the new place deleted it, and shows again once the place draws
  the line ([`lib/futures/step-progress.ts`](../lib/futures/step-progress.ts) `setStepProgress`, *Your progress on
  each step* in the inventory). An agreed number on a cost line the place leaves out stays kept, as before, and is
  now listed in *What you've told DotAmi* and on Your plan as kept and not counted
  ([`lib/roads/evaluate-road.ts`](../lib/roads/evaluate-road.ts)). Nothing new is asked, and nothing leaves the
  computer.
- **About this job's Change keeps your region, and About this job shows in place for a job with no written road
  (2026-10-22, task 28h).** Asks: in Alberta, *Which region are you in?* again, from About this job's **Change**
  in the cockpit, the same eight regions and *I don't know* as Pick a future's step 2b, opened on your own answer
  (or *Choose one*). Keeps: the answer you keep with **Keep this answer** and the day, in the idea's existing
  columns (`Venture.economicRegion`, `economicRegionSetAt`; no migration), on this computer only, through
  `POST /api/futures/<id>/region` ([`lib/futures/region.ts`](../lib/futures/region.ts)): only an answer the list
  offers, only for an idea in Alberta; the same answer again keeps its first day; the area is never set or changed
  there. On Pick a future's step 3 and at the end of the intake, a job with no written road shows About this job's
  rows in place: your job, your place, and in Alberta the area and region as picked so far go to DotAmi's own
  server on this computer in the request's body (`POST /api/jobs/about`, never in an address), which reads the
  government's files that ship with the app and keeps nothing; still nothing is saved until you open a future.
  Nothing is sent off the computer. *What DotAmi knows about you* says both lines' answers also go in a backup
  you save ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts), *Your area*, *Your economic region*).

- **The three steps on Pick a future and at the end of the intake keep the job you pick, and in Alberta your area
  and your economic region (2026-10-22).** Asks: the job closest to your work, on Pick a future and at the end of
  the intake. Skip allowed. Keeps: only the job you click, on this computer. Asks: which area and which economic
  region you're in, once, right after you pick a job (in Alberta only for now). Keeps: your answers and the day,
  on this computer only; deleted with the idea. Nothing is sent. The cockpit's **Export** doesn't carry them (it
  sends the idea's map answers and the road, `app/api/playbook`); a backup you save with the desktop app's **Back
  up…** holds the whole data file, so it holds them, as it holds the rest of the idea (checked 2026-10-22, task 28h,
  [`desktop/backup.mjs`](../desktop/backup.mjs)). The job goes in the idea's existing
  columns (`Venture.occupationCode`, `occupationPickedAt`); the area and the region in four new optional columns
  (`Venture.landscapeArea`, `landscapeAreaSetAt`, `economicRegion`, `economicRegionSetAt`; a hand-written migration
  of four plain column additions,
  [`prisma/migrations/20261022000000_where_you_are`](../prisma/migrations/20261022000000_where_you_are/migration.sql)).
  All of it is written once, by the save that creates the idea at **Look inside**; until then the answers live in
  the page's memory only, never in the window's storage, and a reload starts the steps again with nothing kept. A
  job with no written road saves nothing unless a future is opened. The words typed to find a job go to DotAmi's
  own server on this computer (`POST /api/jobs/search`, which searches the government's example titles that ship
  with the app and keeps nothing) and are never kept; nothing leaves the computer. *Your plan* shows the area and
  the region back. *About this job* reads them as kept, on DotAmi's own server on this computer
  (`GET /api/futures/<id>`): the region to choose which published wage row to show (your region's own row; for I
  don't know or no answer, Alberta's), and the area to show it back; it keeps nothing new, and the region is never
  worked out from the area. Delete with "Your ideas" ticked removes them with the idea
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts), *Your ideas*).

- **A future picked on Pick a future can now hold your third-year sales estimate, and your kept first-year
  what-if counts as told (2026-10-21).** The cockpit asks *Your third-year sales estimate* in *Not told yet* and
  on the Incorporating step, on the general road. The whole-dollar number you type goes in the idea's existing
  column (`Venture.targetRevenueY3`), where the intake's Year 3 box puts it; no agree prompt, as for the
  intake's. The idea's not-said list (`Venture.notSaid`) now names each sales target on its own,
  `sales-target-year-1` and `sales-target-year-3`, instead of one `sales-targets`, which is still read as both,
  except that a first-year number you kept with Keep before the split reads as yours, as Keep marks it now
  ([`lib/scenarios/not-said.ts`](../lib/scenarios/not-said.ts)); no migration and no data update, the column is
  the same JSON list, read as it is.
  Giving the estimate takes the third year off that list; Keep on the what-if takes the first year off it;
  taking either back sets it to 0 and puts it back. Nothing new leaves the computer.

### Packages that ship

- **Electron 44.9.1 in the desktop app, up from 44.8.0 (2026-10-30, #226; Dependabot alert 61).** It
  refuses certificates issued through eMudhra's compromised intermediate certificates, in Chromium's
  networking and in Node's `tls`, `https` and `fetch`
  ([GHSA-jr5w-w6x2-84p9](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9),
  CVE-2026-115570, read 2026-10-30). That makes the update check's connection to GitHub stricter (it goes
  through Electron's own network module; see the changelog), and changes nothing about what DotAmi keeps,
  sends or asks: the [44.9.0](https://github.com/electron/electron/releases/tag/v44.9.0) and
  [44.9.1](https://github.com/electron/electron/releases/tag/v44.9.1) notes (read 2026-10-30) don't mention
  `safeStorage`, which wraps the data file's and the receipts' keys; the fix for windows opened from links
  is for windows DotAmi never opens (`setWindowOpenHandler` in
  [`desktop/main.mjs`](../desktop/main.mjs) denies them all); and DotAmi doesn't use
  `setCertificateVerifyProc`. What Electron's browser engine writes to the data folder or requests on its
  own is still *not checked*.
- **Electron 44.10.1 in the desktop app, up from 44.9.1 (2026-10-31, #229; Dependabot's #212 went only as
  far as 44.9.3).** It brings Node.js 24.22.1, a Node security release with fixes for 8 CVEs (4 rated
  high, 3 medium and 1 low by Node's
  [security notice](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases);
  [Node.js 24.22.1](https://nodejs.org/en/blog/release/v24.22.1); both read 2026-10-31), Chromium
  152.0.7977.169, and fixes Electron copied from Chromium and its parts (ANGLE, Dawn, PDFium, Skia, V8; the
  [44.9.2](https://github.com/electron/electron/releases/tag/v44.9.2) and
  [44.9.3](https://github.com/electron/electron/releases/tag/v44.9.3) notes, read 2026-10-30;
  [44.10.0](https://github.com/electron/electron/releases/tag/v44.10.0) and
  [44.10.1](https://github.com/electron/electron/releases/tag/v44.10.1), read 2026-10-31). That changes
  nothing about what DotAmi keeps, sends or asks: none of those notes mention `safeStorage`, which wraps the
  data file's and the receipts' keys; in the desktop app nothing goes out through Node's TLS (how a program
  makes a secure connection) or DNS (the lookup that turns a web address into a computer's address), since
  the main process's one Node request is to DotAmi's own server on 127.0.0.1 and the server's call to
  Anthropic runs only with `ANTHROPIC_API_KEY`, which [`desktop/main.mjs`](../desktop/main.mjs) takes out of
  its environment; the update check still goes through Chromium's networking; and the File System Access fix
  is for pickers DotAmi's pages never open. One thing the person may see: the time-zone data moves to tzdata
  2026e, in which Manitoba no longer turns its clocks back on 2026-11-01 (the
  [tz database's notes](https://github.com/eggert/tz/blob/main/NEWS), Release 2026e, read 2026-10-31), so
  for a person there the day DotAmi counts as today follows that change
  ([`lib/figures/age.ts`](../lib/figures/age.ts) `localDay`). What Electron's browser engine writes to the
  data folder or requests on its own is still *not checked*.
- **electron-updater 6.8.11 in the desktop app, up from 6.8.9 (2026-10-30, #229; Dependabot's #212).** The
  update checker (started by `loadUpdater` in [`desktop/main.mjs`](../desktop/main.mjs)),
  by its 6.8.10 and 6.8.11 notes and its code compared with 6.8.9's (read 2026-10-30): its requests go only
  to DotAmi's GitHub releases with the same headers, and the install ID still goes with the check and not the
  download (`AppUpdater.js:386-387` and `:488-500`, the same lines as in 6.8.9). A download of only the
  installer's changed parts can now finish where 6.8.9 fell back to the whole file. In its own download
  folder it now removes a stale saved block map and refuses a saved update whose file name is missing or is
  a folder path; with no saved block map it fetches the old version's `.blockmap` from the release before,
  as 6.8.9 did, so that fetch can now happen where 6.8.9 read its saved copy. One new progress line names
  that `.blockmap`'s address on GitHub; `updaterLogger` in [`desktop/log.mjs`](../desktop/log.mjs) keeps it
  as written (it names no folder), and turns the new warnings into its fixed warning line.
- **`@anthropic-ai/sdk` 0.137.0, up from 0.135.0 (2026-10-30, #229; Dependabot's #212).** A request to
  Anthropic is built the same way: the library's code that builds and sends one is 0.135.0's (its client
  gains only a user-profiles section), and the
  [0.136.0](https://github.com/anthropics/anthropic-sdk-typescript/releases/tag/sdk-v0.136.0) and
  [0.137.0](https://github.com/anthropics/anthropic-sdk-typescript/releases/tag/sdk-v0.137.0) notes (read
  2026-10-30) add administration and user-profile endpoints DotAmi doesn't call, change how streamed answers
  are read (DotAmi's one call doesn't stream) and hide one more header from the library's own logs. DotAmi's
  one call ([`app/api/intent/parse/route.ts`](../app/api/intent/parse/route.ts)) runs only in a copy run from
  source with `ANTHROPIC_API_KEY`; the desktop app never calls the model.
- **The installer, built with electron-builder 26.18.0, up from 26.15.3 (2026-10-30, #229; Dependabot's
  #212).** Its settings are in [`desktop/package.mjs`](../desktop/package.mjs) (one-click, per user). Since
  [26.16.0](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.16.0),
  its step that closes a DotAmi still running starts PowerShell with `-NoProfile -NonInteractive`, so the
  person's own PowerShell profile no longer runs inside the installer;
  [26.15.6](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.15.6)
  makes sure the main program and its native files are installed. Nothing about what DotAmi keeps, sends or
  asks changes by the notes for
  [26.15.4](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.15.4) to
  [26.18.0](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.18.0)
  (read 2026-10-30): the other changes are for macOS, Linux, other kinds of
  installer, options DotAmi doesn't set, or the build itself, and the installer's own templates differ from
  26.15.3's only by those PowerShell flags. Running an installer built with 26.18.0 is *not checked*: CI
  builds the app folder, not the installer.

### New powers or permissions

- **Fewer, not more: the desktop app's server answers only DotAmi's own window (2026-10-23).** Until now,
  while DotAmi was open, any program on the computer, including one running under another Windows account on
  a shared PC, could read and change the person's data through `http://127.0.0.1:<port>/api/...` with no
  login (the files themselves stayed out of that account's reach). Where it was: the desktop app on the
  person's own computer, only while it was open; nothing was sent anywhere and there is no sign it was ever
  used. Now each launch makes a fresh random secret that only the window sends, and everything else gets a
  403 ([`lib/http/launch-secret.ts`](../lib/http/launch-secret.ts), [`middleware.ts`](../middleware.ts),
  [`desktop/main.mjs`](../desktop/main.mjs)). Keeps: the secret in the app's memory and the server's
  environment for that launch only; never on the disk, never in the log. Nothing new is kept and nothing
  leaves the computer.

### How to remove it

- **One idea can be deleted by itself (story S2.5.51, pull request 1; the maintainer's rulings of 2026-11-11 and
  2026-11-29).** Asks: the person confirms twice, as for Delete. Keeps: nothing new. Sends: nothing. Until now an idea
  could only be deleted with every other idea, from *Your ideas* in the Delete menu on *What DotAmi knows about you*
  (the page said "Nothing deletes a single idea yet"). Now one idea goes on its own
  ([`lib/privacy/delete-idea.ts`](../lib/privacy/delete-idea.ts); `DELETE /api/ventures/<id>`, which answers only
  DotAmi's own window): its name, notes, answers, links at either end, map progress, progress on each step, figures
  and watched businesses leave the data file in one step, and the file's free space is wiped as Delete does it, so
  the words are not left in its bytes (a test looks for them in the file). The idea's number is taken out of the
  Figure reminders setting (its switch and its "Not this time" answers). What stays, as today: its expense records,
  as "not attached yet" (decision of 2026-10-08), and the sentence typed on the front door for it, among the
  person's statements and tied to no idea. **What it doesn't reach:** the safety copies in the backups folder are
  whole copies of the data file and still hold the idea until Delete's own box for them is ticked; a backup saved
  elsewhere does too; the disk under the file keeps its own spare copies, which the page already says. The Delete
  menu's *Your ideas* box is unchanged. The button, **Delete this idea…**, is at the foot of each idea's card on
  *Your futures* (the maintainer's pick of 2026-12-06): it reads the idea's counts from the data file for the first
  question (`GET /api/ventures/<id>/holdings`, which sends counts only, no words), and the delete sends those counts
  back so a file that changed meanwhile deletes nothing. Also deleting the typed sentence or the expense records
  with the idea is not built: the maintainer wrote notes but pressed no letter, so today's rules stand.
- **The job descriptions typed under *Other…*** (`dotami-employment-suggestions`), which 0.4.1 said to remove
  by hand, no longer need it: the first of the journey's pages to open in this version removes them, with the
  intake in progress (`dotami-journey-v3`) and a statement that couldn't be saved (`dotami-person-unsaved`),
  without reading them (in the desktop app, a launch on another address leaves the usual address's copy for the
  next launch there, as above). **How you left the cockpit** (`dotami-cockpit-folds`) is removed as before:
  Delete doesn't reach it; in the desktop app, close DotAmi and delete the “Local Storage” folder in the data
  folder; in a browser, clear the site's data ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)
  `NOT_CLEARED_BY_DELETE`). The journey held in the window's memory goes with a reload, a new window, the
  desktop app's Go menu or Help → Licences, or closing DotAmi, and Delete takes from it what it takes from the
  data file.

### What the policy will need to say

- **"On the last screen of the typed way in, DotAmi looks in the sentence you typed for a short, fixed list of
  phrases about closing, pausing or selling a business, or being behind on filings, so it can tell you no road is
  written for those yet. It quotes your words back to you on that screen and does nothing else with them."**
  ([`lib/front-door/situation-words.ts`](../lib/front-door/situation-words.ts).)
- **"The window's own storage holds nothing you typed or answered, only how you left the cockpit's screen.
  Until this version it also held the intake in progress, a statement that couldn't be saved and the job
  descriptions typed under Other…; this version removes those where it finds them."**
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `WINDOW_STORAGE`, `RETIRED_WINDOW_STORAGE`.)
- **"DotAmi's desktop app answers only its own window. It does not protect your data from a program running
  under your own Windows account, which can read the app's memory and files. A copy run from source answers
  every program on the computer while it runs."** ([figures-privacy-review.md](architecture/figures-privacy-review.md),
  the rows for another Windows account and for a program running as the person.)

---

## [0.4.1] — 2026-10-20

How you left the cockpit, now also its layers and its tip, kept from one desktop launch to the next; nothing
new in the data file, nothing new sent ([CHANGELOG](../CHANGELOG.md)).

### What DotAmi keeps, and where

- **Keeps: how you left the cockpit's screen, now also the layers you last had on and the first visit's tip
  put away. In this browser only; nothing in the data file, nothing sent. (2026-10-17.)** The calm first view
  (S2.5.30c) keeps more answers under the same browser-storage key as before, `dotami-cockpit-folds`
  (localStorage, [`lib/cockpit/folds.ts`](../lib/cockpit/folds.ts)): one more fold (the road ahead), which of
  the Skills, Money and Rules & tax layers were last on, and whether the
  tip at the top of the road was put away. Yes-or-no answers about the screen only, nothing about the person
  or their ideas, written only once the person folds, opens or switches something. A browser that refuses
  storage gets the calm first visit every time. Cleared with the browser's site data; in the desktop app it now
  lasts between launches (the next line). Listed in the inventory ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts),
  "How you left the cockpit").
- **Keeps: in the desktop app, the window's browser storage now lasts from one launch to the next. Nothing
  new about you is kept, nothing sent; the desktop log gains one line per launch. (2026-10-17.)** The
  desktop app serves its window from
  `http://127.0.0.1:<port>`, and a browser keeps its storage per address and port. Until now each launch
  asked for any free port, so each launch had a new address and found its storage empty. Now it asks for
  the same port every time, one worked out from the data folder's path, not saved anywhere to be
  remembered ([`desktop/app-port.mjs`](../desktop/app-port.mjs)), and any free port only when that one is
  taken. The desktop log (`logs/server.log` in the data folder) names the address each launch serves on,
  as before (`[desktop] server starting on http://127.0.0.1:<port>`), and now also writes, before it,
  whether the port was the usual one for this data folder or a new one because the usual one was taken
  ([`desktop/main.mjs`](../desktop/main.mjs)); neither line holds anything about the person. So the
  two keys DotAmi keeps in the window's storage are read again at the next launch: how you left the
  cockpit (`dotami-cockpit-folds`) and the job descriptions you typed under *Other…* on the intake
  (`dotami-employment-suggestions`), which until now stayed unread in the app's folder after each launch.
  Both were already kept there; now they are used. Chromium also keeps its compiled copy of the app's own
  scripts between launches (its code cache, in the data folder); that holds code, nothing you typed. The
  server still answers only on this computer, behind the same Host check. The inventory's lines for the two
  keys say so. Delete doesn't reach either key, and the app has no button that clears them: the Delete menu
  and the inventory now say they are kept and offered back next time, and how to remove them (close DotAmi
  and delete the “Local Storage” folder in the data folder; in a browser, clear the site's data), where
  until now they said the window's storage from earlier launches was left unread
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `NOT_CLEARED_BY_DELETE`, found in a review).

### What leaves the computer, and to whom

- **Nothing new leaves the computer.** The intake parser's request to the model goes only when a model key
  is set up, as before, and carries the person's words as before. One of the field descriptions DotAmi
  sends with them, the one for buying equipment or a vehicle, is reworded (2026-10-17,
  [`app/api/intent/parse/route.ts`](../app/api/intent/parse/route.ts) `capitalPurchasePlanned`): DotAmi's
  own words, nothing about the person.
- **The model client now brings in `@opentelemetry/api` (2026-10-20, #185).** `@anthropic-ai/sdk` 0.135.0
  (from 0.133.0) depends on `@opentelemetry/api` 1.9.1, the OpenTelemetry interface, which sends nothing
  itself. The client starts its traces from the tracer provider, and adds trace headers through the
  propagator, that the app registers with that interface
  (`node_modules/@anthropic-ai/sdk/internal/tracing.js`, `getTracer` and `injectContext`); with none
  registered, both do nothing. DotAmi registers none: no file in `app/`, `lib/`, `components/` or
  `desktop/` names OpenTelemetry. Whether another package in the built app registers one is *not checked*.
- **For developers only, `npm run eval:intent` (2026-10-20, S2.5.29f).** It sends the words of the
  invented ideas in [`tests/fixtures/ideas/v1.ts`](../tests/fixtures/ideas/v1.ts) to the model API on the
  developer's own key, through the intake parser's own route; nothing of any person's. It refuses without
  a key, does nothing in CI, isn't part of `npm test`, and writes only idea ids to
  `test-results/intent-eval.md` ([`scripts/eval-intent.mjs`](../scripts/eval-intent.mjs)). It is not in the
  app or the installer.

### Packages that ship

- **Electron 44.8.0 in the desktop app, up from 44.7.0 (2026-10-20, #185).** Chromium 152.0.7977.167 and
  Node 24.22.0 (from 152.0.7977.130 and 24.21.0), with fixes Electron copied from Chromium and V8
  ([release notes for 44.8.0](https://github.com/electron/electron/releases/tag/v44.8.0), read
  2026-10-20). Nothing about what DotAmi keeps, sends or asks changes by those notes: they don't mention
  `safeStorage`, which wraps the data file's and the receipts' keys; the `net.fetch` and `session.fetch`
  fix is for calls DotAmi doesn't make; the `utilityProcess` fix is for messages posted with
  `process.parentPort.postMessage()`, which DotAmi's server doesn't use; the new notification buttons are
  for Linux. What Electron's browser engine writes to the data folder or requests on its own is still *not
  checked*.
- **Next.js 15.5.28, React and React DOM 19.3.1, and `@anthropic-ai/sdk` 0.135.0 (2026-10-20, #185)**, with
  `@opentelemetry/api` 1.9.1 newly pulled in by the last (above). Versions read from the installed packages.
- **`fast-check` 4.10.2 is for tests only** (a development package in `package.json`, used by
  `tests/idea-properties.spec.ts`, `tests/idea-properties-plants.spec.ts` and
  `tests/helpers/idea-properties.ts`); nothing in the app imports it.

### New powers or permissions

- **None on the computer.** The window's bridge to the desktop app is unchanged since 0.4.0
  ([`desktop/window-preload.cjs`](../desktop/window-preload.cjs) has no change). The desktop app's own
  change is which local port it asks for first ([`desktop/app-port.mjs`](../desktop/app-port.mjs)); the
  server still listens on 127.0.0.1 only, behind the same Host check. No route was added.

### What the person must agree to

- **Nothing new.** No prompt was added, and the agree prompts' words are unchanged (only their text sizes
  changed). Putting away the cockpit's first-visit tip with **Got it** agrees to nothing; it only keeps the
  tip away in this browser (above).

### How to remove it

- **How you left the cockpit** (`dotami-cockpit-folds`) and **the job descriptions typed under *Other…***
  (`dotami-employment-suggestions`): Delete doesn't reach either, and the app has no button that clears
  them. In the desktop app, close DotAmi and delete the “Local Storage” folder in the data folder; in a
  browser, clear the site's data ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)
  `NOT_CLEARED_BY_DELETE` and `WINDOW_STORAGE`).

### What the policy will need to say

- In the desktop app, what the window keeps in its own storage lasts from one launch to the next since
  0.4.1: how the person left the cockpit (yes-or-no answers about the screen only) and the job
  descriptions they typed under *Other…* on the intake, which are their own words. Delete doesn't reach
  either; the person removes them by deleting the “Local Storage” folder in the data folder, as the
  Delete menu says.

---

## [0.4.0] — 2026-10-17

Your destination, Pick a future and the cockpit's answers, skill marks and step progress, an invented
example, your plan to print, and businesses you're watching ([CHANGELOG](../CHANGELOG.md)).

### What DotAmi keeps, and where

- **Keeps: businesses you choose to watch, with your notes. On this computer only; deleted with the idea.
  (2026-10-17.)** A new table in the data file, `WatchedBusiness`
  ([`prisma/migrations/20261017000000_watched_businesses`](../prisma/migrations/20261017000000_watched_businesses/migration.sql),
  one CREATE TABLE and its index; no other table changes): for each idea, the businesses the person adds
  under *Others in this line of work* in the cockpit, each the name as they typed it, an optional link, their
  note, and the links to ads they saw, each with the day they set. Only `http://` and `https://` links are
  kept ([`lib/landscape/links.ts`](../lib/landscape/links.ts)). Nothing checks it, no rule reads it, and it is
  not in the plan export. It can be about other people: a business can be one person trading under their own
  name, so the inventory says so on *What DotAmi knows about you* ("About other people"). Taken out by
  *Remove* beside a business, by deleting the idea, or by Delete's new *Businesses you're watching* box
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)). Read and changed only from DotAmi's own window
  (`/api/futures/<id>/watched`). Nothing new is sent: the panel's links to Meta's and Google's ad libraries,
  and the person's own links, open in their browser only when clicked, with nothing about the person or the
  idea in the address; DotAmi itself requests none of them.

- **The sentence typed on the front door, and the goal chips, are kept with the idea (2026-10-11).**
  Until now both lived only in the browser tab (`dotami-journey-v3` in sessionStorage) and went when it
  closed. When the intake first saves an idea, the sentence becomes one of the person's statements
  (`PersonStatement`), word for word, dated the day they typed it in their own calendar, with a new
  optional link to the idea (`PersonStatement.ventureId`); the goal chips as they stood on the intake go
  on the idea (`Venture.goals`, a list of the four chip ids; some can be marked by the parser from the
  sentence and confirmed on the intake, so the card says "Goals marked on the intake", not "you picked").
  The sentence is written once per sentence typed: only by the save that creates an idea
  ([`lib/db/ensure-venture-from-scenario.ts`](../lib/db/ensure-venture-from-scenario.ts)), and only until
  a save has kept it or the person has deleted their statements; after either, the tab's draft marks it
  done (`manualEntryDone`, [`lib/journey/first-save.ts`](../lib/journey/first-save.ts)) and never sends it
  again, so a second "Open my map" from the same tab neither copies it nor writes back one the person
  deleted. A new sentence typed afterwards is kept with the next idea. Later saves of an idea never write
  either again. Shown back on the idea's card, and in "In your words" on About you and the map's rail as
  "typed for your idea “…”"; neither feeds any rule. The migration is
  two plain column additions ([`prisma/migrations/20261011120000_first_words`](../prisma/migrations/20261011120000_first_words/migration.sql)).
  Nothing about what leaves the computer changes: the sentence was already sent to the intake's parser
  as before (only when a model key is set), and is now also kept in the data file.
- **What the future cockpit will be told can now be kept (2026-10-11).** The storage for the cockpit's
  phase 1 ([docs/architecture/future-cockpit.md § 7, Storage as built](architecture/future-cockpit.md)),
  added before any screen wrote to it; the cockpit's screens and Your destination write to it since
  2026-10-12 (the lines below). Three new tables in the data file: **skill marks** (`SkillMark`: the
  person's mark, *have*, *learning* or *not yet*, on a skill item from a road's list or on a skill they added in their own
  words, with the day; kept for the person, not for an idea), **progress on each step** (`StepProgress`:
  per idea, road and step, the status *doing*, *done* or *not for me*, the *done when* lines ticked, and
  the moment of each status change, the newest 100 per step), and **numbers about the person**
  (`PersonFigure`: today only the yearly income they want, before tax, in whole cents, with its
  currency, state and days; it goes through the same propose-then-agree steps as a figure, and agreeing
  to a new one takes back the old one). New optional columns: on an idea, the road it is drawn on, the
  ending picked at each fork of that road and the person's own month and year (`Venture.roadId`,
  `forkPicks`, `targetMonth`); on a statement, whether it is the answer to "where do you want to be"
  (`PersonStatement.kind`); on a figure, the road, step and cost line a start-up cost prices and where its
  amount came from (`Figure.roadId`, `roadStepId`, `costLineId`, `amountFrom`). Two new figure kinds,
  each one day's amount, never negative: the savings the person would put toward starting
  (`savings-for-start`) and their number for one named start-up cost (`start-up-cost-line`); the Ideas
  page's form doesn't offer them. The storage code is in [`lib/futures/`](../lib/futures/); the migration
  is hand-written, plain column additions and three new tables
  ([`prisma/migrations/20261011180000_cockpit_storage`](../prisma/migrations/20261011180000_cockpit_storage/migration.sql)).
  Nothing about the person leaves the computer. What is asked, and where, is in the lines below; DotAmi's
  figures routes also accept the two new kinds, so a program on this computer could propose one; like
  any figure, it waits for the person's agreement in DotAmi's own window.
- **Each idea's place is stored as its international code, and every cockpit answer has its date
  (2026-10-12).** The data file now writes an idea's province as its code from ISO 3166-2:CA (`CA-AB`
  for Alberta, where it wrote `AB`); the maintainer's decision of 2026-10-11. A hand-written migration
  rewrites the ideas already saved with one `UPDATE`
  ([`prisma/migrations/20261012000000_place_codes`](../prisma/migrations/20261012000000_place_codes/migration.sql)),
  and an older backup is moved over when it is restored. What DotAmi shows, exports and answers still
  says `AB`. Two more optional columns on an idea keep the moment the person chose its road and set
  its month (`Venture.roadChosenAt`, `targetMonthSetAt`), and each ending picked on a road keeps the
  moment it was picked, inside `forkPicks`, so *What you've told DotAmi* can date each answer. Agreeing
  to a new savings number for an idea, or a new number for the same start-up cost, now takes back the
  one agreed before (kept, as *taken back*). A savings number or a start-up cost has to be dated the
  day it is given. On today's Alberta road a step's status stayed with the map at first; since the
  cockpit's first screen it is kept in the step-progress table too (the next line). Nothing new leaves
  the computer or is asked.
- **The cockpit now asks, and keeps what the person gives (2026-10-12).** The cockpit's first screen
  ([docs/architecture/future-cockpit.md § 2, Cockpit screen as built](architecture/future-cockpit.md))
  writes to the storage above for the first time. It asks, all optional and one click or one box at a
  time: a step's status (*doing*, *done*, *not for me*) and its *done when* ticks (`StepProgress`); a mark
  on each skill a road lists and on skills the person adds in their own words (`SkillMark`); their own
  number for a named start-up cost line, with where it came from, and their savings for starting (two
  figures, proposed and then agreed in the agree prompt, never counted before); and their own month and
  year (`Venture.targetMonth`). **Changed from the line above:** on today's Alberta road a step's status
  the person sets is now kept in `StepProgress` too, because the map's own *active, done, set aside*
  lists are worked out from its toggles on every load and never held a status the person set; those
  lists are untouched. Three new routes answer only DotAmi's own window (`POST /api/futures/<id>/progress`,
  `/date`, `POST /api/skill-marks`); one read (`GET /api/futures/<id>`) gives back an idea's kept
  answers, the person's skill marks, the yearly income they agreed to and the idea's first sentence, to
  any program on this computer, like the figures list. Nothing new leaves the computer.
- **The cockpit's second part asks a few more things, and keeps one more (2026-10-12).** The cockpit now
  lists *What you've told DotAmi* (every answer kept, with its day, worked out from what is already
  stored; nothing new is stored for the list) and *Not told yet*, whose one-question box asks, one at a
  time and each optional with *I don't know*: the month and year, savings for starting (through the agree
  prompt, as before), the structure, whether the person is buying equipment, a vehicle or tools, a pick at
  each of today's map forks, and the yearly sales at which they'd incorporate. Each is kept where the same
  answer is already kept (the idea's saved map, `Venture.targetMonth`, a figure). **New:** *This is mine*
  under *Compare the two endings* keeps the ending the person picked at a fork of a road other than today's
  in `Venture.forkPicks` (a column already listed) through a new route that answers only DotAmi's own
  window (`POST /api/futures/<id>/ending`, [`app/api/futures/[id]/ending/route.ts`](../app/api/futures/[id]/ending/route.ts)).
  The what-if bar's number is kept nowhere; only **Keep** writes it, as the idea's own first-year sales
  (the intake's Year 1 field, kept with the map), never as a figure. Receipts and *This visit* are
  worked out on screen and kept nowhere. Nothing new leaves the computer.
- **The idea's saved map keeps two more of the person's own answers (2026-10-12, after review).** In the
  same JSON as the GST and incorporation picks (`ScenarioState.activeBranches`), each under its own key
  ([`lib/db/scenario-state-json.ts`](../lib/db/scenario-state-json.ts)): `decided`, the forks the person
  picked a side at (until now kept in the browser tab only, so a pick of the map's default side was lost
  on reload), and `equipmentNo`, set only when the person answered No to buying equipment, a vehicle or
  tools in the one-question box. A Yes is kept where it was (`Venture.capitalPurchasePlanned`); the
  intake's chip left off is no longer saved as a no. Both are written only by the idea's save, read
  wherever the idea is read (the cockpit, its export, `/api/readout`), and deleted with the idea. The save route (`/api/scenario/save`) now
  also puts the idea as it was kept, read back from the data file, in its answer to whatever saved it on
  this computer (the cockpit or the intake); nothing new leaves the computer.
- **Seven more cost lines the person may price on today's Alberta road (2026-10-12).** *Sole Prop
  activation* now names tools and equipment, a space deposit, insurance, a vehicle, first materials,
  software and money to live on while starting
  ([`lib/engines/roads/v2026/starting-any-business-ab.ts`](../lib/engines/roads/v2026/starting-any-business-ab.ts)).
  Each is a blank with *Add your quote*; a number the person gives is kept the way the line above says
  (a `start-up-cost-line` figure, proposed then agreed). No new kind of answer, table or route; nothing
  new leaves the computer.
- **The job the person picks for the government's skills list is kept with the idea (2026-10-12).** The
  cockpit's Skills list asks, optionally, for *the job closest to the work you'd do yourself*, searched
  among the government's 900 job names, which are part of the app (nothing is looked up online). The pick
  is kept as the job's code on the government's list and the moment it was picked, in two new optional
  columns on the idea (`Venture.occupationCode`, `occupationPickedAt`; a hand-written migration of two plain
  column additions,
  [`prisma/migrations/20261013000000_job_pick`](../prisma/migrations/20261013000000_job_pick/migration.sql)).
  The person's marks on that job's list are skill marks like any other (`SkillMark`), kept for the person,
  so they stay when the job is changed or taken back. A new route answers only DotAmi's own window
  (`POST /api/futures/<id>/job`), and `GET /api/futures/<id>` now gives back the pick. The job's code is
  never put in a link. Nothing leaves the computer.
- **The person's own "I'd incorporate at $___" is kept with the idea (2026-10-11).** A whole-dollar
  amount the person types on the Incorporating stage, or nothing. It is stored in the idea's existing
  map row (`ScenarioState.activeBranches`, the JSON that holds the GST and incorporation picks) under
  its own key `incorporateAt`, so no table or column was added
  ([`lib/db/scenario-state-json.ts`](../lib/db/scenario-state-json.ts)). It is set only by what is
  saved for the idea: the person's typing on the Incorporating stage or, since the cockpit's second part
  (2026-10-12), in its one-question box, or a program on this computer that saves the idea through
  DotAmi's own save route (`/api/scenario/save`, which accepts it like the rest of the idea). It lights
  one stage, and the cockpit shows it back as one of the person's answers (*What you've told DotAmi*,
  with what it changed, and the printed plan); it is read by nothing else. It is also in the browser
  tab's saved draft (`dotami-journey-v3`), like the rest of the idea, and in the readout API's `scenario`. Nothing leaves
  the computer.
- **The way in: Your destination and Pick a future (2026-10-12).** The front door's first door,
  *Start from where I want to be*, asks four questions
  ([`lib/front-door/questions.ts`](../lib/front-door/questions.ts)). Where the answers go:
  - *Where you want to be*, in the person's own words: kept at once as one of their statements
    (`PersonStatement`, `kind: "destination"`), word for word, dated the day they gave in their own
    calendar, through DotAmi's own statements route. "I don't know yet" keeps nothing new and deletes
    nothing: words kept before stay, still shown on top of the futures picked there, and the receipt
    says so and points to Delete (statements go all at once).
  - *The yearly income you want, before tax*: proposed, then kept only once the person agrees in the
    prompt (`PersonFigure`, kind `income-wanted`); three new routes on DotAmi's own server
    (`/api/person-figures/propose`, `/agree` from DotAmi's own window only, `/discard`). "Skip" keeps
    nothing new; turning it down keeps it in the data file as *discarded*, shown nowhere, as a
    turned-down figure is, and the receipt says so (*"Turned down. It stays in your data file, marked
    turned down and shown nowhere, until Delete on What DotAmi knows about you removes it."*). Neither
    takes back an income agreed before, and the receipt says it still stands. A number proposed and
    then left (the prompt closed without deciding) stays *proposed*, shown nowhere, until Delete.
  - `/start` is drawn on the server, which reads the newest destination and the agreed income from the
    data file (`lib/front-door/kept.ts`) to show them as answered; nothing new is kept by that read, and
    nothing leaves the computer.
  - *A business, a job or career, or both* and *the province or territory*: held in the browser tab's
    draft (`dotami-journey-v3`, with what the other two came to and the income's amount if agreed) until
    a future is picked. Picking one saves a new idea with the place, the road picked (`Venture.roadId`,
    `roadChosenAt`) and that answer with its moment (new columns `Venture.lookingFor`,
    `lookingForSetAt`, migration `20261012120000_looking_for`, two plain added columns). The idea's
    employment status is kept as **not said** (a new value, `NOT_SAID`), since this way in doesn't ask
    it. Its kind of venture, equipment and revenue estimates aren't asked either: their columns keep the
    intake's starting values (*Service*, no, 0), and a new column, `Venture.notSaid` (migration
    `20261012130000_not_said`, one plain added column, `[]` for every other idea), lists them as not
    said, so no screen or export shows those values as the person's. Pick a future lists road 0 and,
    since the maintainer's yes of 2026-10-13, the first written future, whose sources no person has read
    yet (its card says so); an idea picked on it keeps that road's id in `Venture.roadId`, as above.
  - *Not here yet?* on Pick a future keeps the person's note as one of their statements.
  The cockpit's read of an idea (`GET /api/futures/<id>`) now also gives the person's newest destination,
  so the goal bar can show it on an idea with no sentence of its own. None of it is read by a rule, and
  nothing leaves the computer: these answers go only to DotAmi's own server, never to a model, and the
  front door's first door says *"What you type here stays on this computer."* only of itself (the second
  door's sentence still goes to the intake's parser, which uses a model when a key is set up).
- **The desktop app's log keeps less when an update check, a backup or a restore fails (2026-10-12).**
  Four lines in [`desktop/main.mjs`](../desktop/main.mjs) wrote the whole error into the log
  (`logs/server.log` in the data folder): a failed update check, a failed backup, a refused restore and
  a restore that couldn't replace the data. An error's message can name the file the person chose and
  the folders around it, which hold their Windows account name. They now write the error's name and
  code, as DotAmi's routes already did (for a refused restore, which of a few kinds of refusal, such as
  "damaged"). The update checker's own error report, which it writes with the error's stack, now leaves
  one fixed line, and so do its warnings and the progress lines that report a failure, which can carry
  an error's message (`updaterLogger` in [`desktop/log.mjs`](../desktop/log.mjs)). Its other progress
  lines are written as given, as before; one of them names the folder an update downloads to. The dialogs the person sees are unchanged. One write keeps the error's words on
  purpose, as before: a failed database update, which update failed and what the database objected to.
  [`tests/error-logging.spec.ts`](../tests/error-logging.spec.ts) now reads every file under `desktop/`
  for the same rule, writes to the log file included.
- **Which cockpit panels the person folded, in the browser's own storage (2026-10-12).** The cockpit's
  venture details, goal bar, right-hand panel and map legend each fold, and the yes-or-no answers (four
  at first, five since 2026-10-13, the next line) are kept in `localStorage` under
  `dotami-cockpit-folds`, a JSON object such as
  `{"rail":true,"goal":false,"panel":false,"legend":true}` ([`lib/cockpit/folds.ts`](../lib/cockpit/folds.ts)),
  so the cockpit opens the way the person left it. Nothing about the person or their ideas is in it,
  nothing goes in the data file, nothing leaves the computer. Listed in
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `WINDOW_STORAGE`, so `/your-data` shows it. In
  the desktop app each launch has its own local address and so its own empty storage: the answers last
  until the app closes, and earlier launches' answers stay in the app's own folder, unread.
- **One more yes-or-no answer in the cockpit's folds (2026-10-13).** The what-if bar under the map folds
  too, so `dotami-cockpit-folds` now holds five answers, the fifth under `whatIf`
  (`{"rail":true,"goal":false,"panel":false,"legend":true,"whatIf":false}`). Still nothing about the
  person or their ideas, nothing in the data file, nothing leaves the computer; the inventory's line on
  `/your-data` says five.
- **Your plan, a page to read and print, keeps nothing and sends nothing (2026-10-13, issue #41).** The
  cockpit's Export opens `/plan?venture=<id>`: one idea's plan, drawn by DotAmi's own server from what the
  data file already holds (the person's words for the idea and their newest destination, their agreed
  income, the road and its ending, step progress, skill marks, agreed cost-line numbers and savings, the
  told list) and the catalogs ([`lib/futures/read-plan.ts`](../lib/futures/read-plan.ts),
  [`lib/cockpit/plan.ts`](../lib/cockpit/plan.ts)). One new page; no new table, column, browser-storage key,
  API route or request; only the idea's id travels in the address, as the cockpit's does. **Print** is the browser's
  own `window.print()`: the computer's print window opens, and the person picks a printer or a PDF.
- **The update checker's install ID is now in the inventory and on `/your-data` (2026-10-14; found in
  the review of #169).** Nothing new is kept: electron-updater has kept it since the desktop app's first
  version, unlisted. In the installed app only, the first update check makes a random ID (a UUID from
  4096 random bytes) and saves it in `.updaterId` in the data folder
  (`node_modules/electron-updater/out/AppUpdater.js:501-526`, 6.8.9); it is the updater's file, which
  DotAmi doesn't write, read or remove. Its line *"Generated new staging user ID: <id>"* (`:518`) is an
  info line, which `desktop/log.mjs` `updaterLogger` keeps, so `logs/server.log` holds the ID too, and
  both "how to remove it" texts (the file's row and Delete's list of what it can't reach) say an earlier
  ID stays in the log.
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) gains a `FOLDERS` row for the file, the ID in
  the log's row, and a line in `NOT_CLEARED_BY_DELETE`; Settings' Privacy group names it
  ([`components/settings/settings-page.tsx`](../components/settings/settings-page.tsx)).
  [`tests/privacy-inventory.spec.ts`](../tests/privacy-inventory.spec.ts) reads `AppUpdater.js` and fails
  while a file it writes beside the data file, or a header it adds to the check, isn't listed. What the
  app does is unchanged; whether DotAmi needs the ID is still open.

### What leaves the computer, and to whom

- **The update check goes out earlier in each start (2026-10-14).** The installed app now asks GitHub
  for a newer version as soon as its log is open, before the server starts, instead of after the first
  page has loaded ([`desktop/main.mjs`](../desktop/main.mjs) `start()`,
  [`desktop/update-check.mjs`](../desktop/update-check.mjs)). The same request as before, and still once
  per start: GitHub sees the computer's internet address and which version it runs, and also a random
  install ID that electron-updater 6.8.9 adds to every check (the `x-user-staging-id` header,
  `node_modules/electron-updater/out/AppUpdater.js:387`). The updater makes that ID the first time it
  checks, keeps it in a file of its own, `.updaterId`, in the data folder, and sends the same one on
  every start after (`AppUpdater.js:501-526`); its line saying it made one goes into `logs/server.log`.
  None of the person's data is in the request. What changes: the check now also goes out on a start that
  stops before the main window (a start that fails, or one the person ends at a question asked before
  the main window, such as the lost-key window), where before it didn't, so such a start now also
  creates `.updaterId` if it isn't there yet, and a newer version can start downloading then too (it
  stops when DotAmi quits, and installs only on the person's click). The ID, its file and its log line
  are older than this change; the line below and the last line under *What DotAmi keeps* add them to
  the inventory.
  A copy run from source and the test runs still never check.
- **The update check's entry names the install ID (2026-10-14).** *The update check* in
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `SENT_ELSEWHERE`, shown on `/your-data`, now
  says GitHub also sees a random install ID, the same on every check, and names the header in a new
  developer field, `headers`: `x-user-staging-id`, set before every check
  (`node_modules/electron-updater/out/AppUpdater.js:386-387`) and so sent with the requests that look for a
  newer version (the release list, the latest tag and `latest.yml`, through `providers/Provider.js`
  `createRequestOptions`); the installer download doesn't carry it (`AppUpdater.js:488-500` adds only
  `autoUpdater.requestHeaders`, which DotAmi doesn't set). Its *when* now also names Help → Check for
  updates, and *can it be taken back* says no, with deleting the file as the way to get a new ID.
  Nothing new is sent; this is the list catching up.

- **The front door's example future keeps nothing, and reads nothing of the person's (2026-10-13).**
  *Show me an example first* opens `/example/mara`: an invented person's answers, shipped as data in the
  app ([`lib/examples/mara.ts`](../lib/examples/mara.ts)), drawn read-only in the cockpit. It writes no
  row (every control that would save is disabled or says it is an example, and no request that writes is
  sent), it doesn't ask for the person's ideas, figures, settings or statements, and it reads and writes
  no browser storage: the page sits outside the journey's pages, so the tab's journey draft
  (`dotami-journey-v3`) isn't touched, and its folds are remembered nowhere (`dotami-cockpit-folds` is
  neither read nor written there). [`e2e/example-future.spec.ts`](../e2e/example-future.spec.ts) compares
  the data file's row counts, both storages and the requests sent before and after clicking Keep and
  Export (the two save controls that aren't disabled), checks that every other save control is disabled,
  and fails on any request to DotAmi's API but the law-text route. No inventory entry changes.
  Since 2026-10-14 its *Where these numbers come from* panel lists the pages behind Mara's numbers
  (Canadian tool sellers, software makers' pricing pages, Government of Alberta and Government of Canada
  statistics, the cabinetmaker trade's Alberta curriculum guide, Red Seal standard and job classification,
  and four commercial real-estate reports from CBRE and Cushman & Wakefield) as plain links: the page
  loads none of them, and only a click opens one, in a new tab, where that site sees the visit as from any browser. Nothing of the
  person's goes with it; the browser test checks the panel sends no request.

### Packages that ship

- **Electron 44.7.0 in the desktop app, up from 44.5.1 (2026-10-11).** The same browser engine
  version (Chromium 152.0.7977.130) and Node (24.21.0), with 55 fixes Electron copied from Chromium
  and the parts it is built from ([electron/electron#54666](https://github.com/electron/electron/pull/54666),
  [#54657](https://github.com/electron/electron/pull/54657); release notes for
  [44.6.0](https://github.com/electron/electron/releases/tag/v44.6.0) and
  [44.7.0](https://github.com/electron/electron/releases/tag/v44.7.0), read 2026-10-11). Nothing about
  what DotAmi keeps, sends or asks changes: neither release's notes mention `safeStorage`, which wraps
  the data file's and the receipts' keys, and the one `net.fetch` fix is for a call DotAmi doesn't
  make. The desktop build's `THIRD-PARTY-NOTICES.txt` names the new version
  ([`desktop/notices.mjs`](../desktop/notices.mjs) reads it from the installed package). What
  Electron's browser engine writes to the data folder or requests on its own is still *not checked*.

- **The government's skills list ships as data (2026-10-12).** Each job's name and its skills and knowledge
  ratings, from OaSIS 2025 Version 1.0 (Employment and Social Development Canada, Open Government Licence –
  Canada), are compiled into the app ([`lib/engines/oasis/v2026/data.ts`](../lib/engines/oasis/v2026/data.ts),
  129 KB of text; about 360 KB in the built app, measured in a production build; the installer was not built to
  measure). Not a package: it can reach nothing. The third-party notices list it with the licence's
  attribution line, under *Data*.

### New powers or permissions

- **None on the computer.** The window's bridge to the desktop app is unchanged since 0.3.0
  ([`desktop/window-preload.cjs`](../desktop/window-preload.cjs) has no change), and the desktop app's own
  changes are when the update check runs and what its log keeps (both above). The new routes on DotAmi's
  own server are listed above, each with which callers it answers; **Print** on the plan is the browser's
  own print window.

### What the person must agree to

- **The yearly income on Your destination (2026-10-12)** goes through an agree prompt of its own
  ([`components/front-door/income-agree-prompt.tsx`](../components/front-door/income-agree-prompt.tsx)):
  the amount, typed by the person, per year, with the day, and *"It shows as your target at the top of
  each future you open. Nothing compares it with anything."*; **Agree** or **No, I'll do it myself**.
  Only DotAmi's own window can agree (`Sec-Fetch-Site: same-origin`, as for figures).

### How to remove it

- **The cockpit's folds** (`dotami-cockpit-folds`) go when the browser's site data for DotAmi is
  cleared. Opening every panel again leaves the key in place with five "no" answers; DotAmi has no button
  that removes it.
- **The first sentence** is one of the person's statements: Delete on `/your-data` with "Your
  statements" ticked removes it with the rest, and the idea's card stops showing it. Deleting "Your
  ideas" keeps it, tied to no idea, and the menu says so before the person confirms ("Statements
  attached to them: N (they stay, as “not tied to an idea”)",
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `DELETE_MENU`). Deleting statements also marks
  the sentence still in that tab's intake draft as done, so that tab can't write it back; another tab
  open at the time keeps its own draft, and writes its sentence only if no save there had kept it yet.
  **The goal chips** are part of the idea and go with "Your ideas". Neither can be removed one by one,
  like every statement.
- **The cockpit's storage (2026-10-11):** Delete on `/your-data` gains two boxes, **Your skill marks**
  and **The yearly income you said you want**, because both belong to the person and stay when ideas
  are deleted; each wipes every row of its table. **Progress on each step**, an idea's road, endings and
  month, and the two new kinds of figure go with "Your ideas" (the figures also with "Your figures"); the
  answers to "where do you want to be" go with "Your statements", all at once
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `DELETE_MENU`). Since the cockpit's screens
  (2026-10-12, the lines below), *I don't know* removes one mark; no screen removes one step's progress
  (its status can be taken back, and the row stays) or one income target (agreeing to a new one takes
  back the one before, kept as *taken back*).
- **From the cockpit (2026-10-12):** *I don't know* on a skill removes its mark; pressing a step's status
  that is on takes it back (the change stays in the step's list of changes); unticking a *done when* line
  removes the tick; **Clear** removes the month. A savings number or a quote is taken back the way any
  figure is, and agreeing to a new one takes back the old one. Rows stay until Delete, as above.
- **From *What you've told DotAmi* (2026-10-12):** **Take back** on a row removes that one answer the same
  way: a mark or a status through its route, ticks emptied, a quote or savings retracted (kept as
  retracted), the month cleared, an ending picked on a road other than today's removed from
  `Venture.forkPicks`, and the idea's own answers returned to not given (the structure, a map pick back to
  the map's default, kinds of work, sales, hire-first, equipment, the incorporation number). The place, the
  kind of venture and the work situation can be changed but not taken back (the map needs them).
- **The job picked (2026-10-12):** **Take back** in the cockpit's Skills list clears it from the idea (both
  columns); Delete on `/your-data` with "Your ideas" ticked removes it with the idea. Marks on its list go
  with "Your skill marks", or one by one with *I don't know*.
- **The "I'd incorporate at" number**: emptying the box on the Incorporating stage removes it at the next
  save; Delete on `/your-data` with "Your ideas" ticked removes it with the idea's map row.
- **Your destination's answers**: the destination goes with "Your statements" on Delete, the income with
  "The yearly income you said you want", and the business / career / both answer and the road with the
  idea ("Your ideas"). The answers held in the browser tab go when the tab closes, or when the front
  door's **Map it** starts a new journey.
- **The update checker's install ID (2026-10-14):** close DotAmi and delete `.updaterId` in the data
  folder; the next update check makes a new random ID and sends that one. Delete on `/your-data` doesn't
  reach it, and its list of what it can't reach says so; the copy of the ID in `logs/server.log` stays
  with the log, which nothing clears. What GitHub already received can't be taken back.

### What the policy will need to say

- The words a person types on the front door to describe an idea are kept in the data file, with the day
  they typed them, until they delete their statements; deleting the idea alone doesn't remove them.
- Since the cockpit's first screen (2026-10-12): the person's marks on skills, their progress on each step
  (on every road, today's Alberta road included), their own month and their own numbers for savings and
  start-up costs are kept in the data file on their computer; so is the yearly income they want, from
  the moment they enter it on Your destination and its agree prompt opens (since 2026-10-12): kept
  whether it is then agreed, turned down, left waiting or later taken back, until Delete removes it;
  outside that prompt, only an agreed one is shown or used. The skill marks and the income target are
  kept for the person, not for an idea, so deleting ideas doesn't remove them; each has its own Delete box. None of it is used to rank anything.
- A sales amount at which the person says they'd incorporate is kept with the idea if they type one; it is
  their own planning number, never set by DotAmi.
- The job a person picks as closest to their work is kept with the idea, only if they pick one; DotAmi
  shows the government's list for it and never says which skills a business needs. The list is the
  government of Canada's, under the Open Government Licence – Canada, which DotAmi attributes and which
  doesn't mean the government endorses DotAmi or anyone's use of it.
- A plan the person prints or saves as a PDF (2026-10-13) holds their own words, marks, progress and
  numbers for that idea; where the paper or the file goes from there is the person's choice. DotAmi sends
  it nowhere.
- The installed app's update check sends GitHub, besides the computer's internet address and the version,
  a random install ID that the update package makes once per data folder and sends unchanged on every
  check, so the checks from one copy can be linked to each other. It is kept in the data folder and in
  the log, holds nothing about the person, and changes only when the person deletes its file.

---

## [0.3.0] — 2026-10-10

Your data file and receipts locked to your Windows account, passphrase-locked backups, your
expenses and receipts, the Delete menu and the four T2125 totals ([CHANGELOG](../CHANGELOG.md)).

### What DotAmi keeps, and where

- **Locking the data file can be turned off, and a new data folder is asked first ([8i], 2026-10-10).**
  A brand-new data folder is no longer encrypted without asking: it gets the same window as an existing
  plain file, and **Not now** or **Never…** leave it unencrypted (no `database.key` is made). Unticking
  **Encrypt the data file** in Settings, after a warning, makes the next start decrypt the data file and
  the safety copies locked with its key, then overwrite `database.key` with zeros and delete it, once
  nothing opens with it any more (a safety copy another program has open keeps it until a later start;
  one an earlier Delete still owes is left encrypted for that delete, never decrypted first). A fourth file,
  `database-turned-off.json`, records that locking was turned off: it holds only the key's id (the 16
  characters `database.key` shows), never the key, and later starts decrypt a safety copy or delete the key
  only while it names that key; it goes when the key is deleted or the switch is ticked again. Without it,
  DotAmi never decrypts a safety copy or deletes a key on its own (until the review of 2026-10-10 a key
  that opened beside a plain file after "Never" was taken for a turn-off: a data file moved out of the
  folder, then Never for the new one, would have lost its key). A data file that fails SQLite's own check
  isn't decrypted: it stays encrypted, DotAmi starts as before, and the switch is ticked again.
  While a file is decrypted, three files of DotAmi's own may be in the data folder for moments: a note,
  `database-decrypting.json` (which file, the step, the copy's size and SHA-256), the decrypted copy
  being made, `dotami.db.decrypting` (everything the data file holds, unencrypted, as the person chose),
  and the encrypted original being wiped, `dotami.db.encrypted-to-wipe`; the same suffixes can follow a
  safety copy's name in `backups/`. If another program holds the file being decrypted, the decrypted copy
  is overwritten with zeros and deleted at once (until the review of 2026-10-10 it stayed beside the
  encrypted file until the next start, still holding what Delete removed meanwhile). *What DotAmi knows
  about you* lists all four files. Only the data file:
  receipt files keep their own encryption and their own key. A copy run from source is unchanged
  ([`desktop/decrypt-database.mjs`](../desktop/decrypt-database.mjs),
  [database-encryption.md § 15](architecture/database-encryption.md)).

- **What a second review of turning locking off changed ([8i], 2026-10-10).** A decrypted copy that
  can't be finished (a full disk, say) is overwritten with zeros and deleted at once, as one another
  program blocks is: the data file stays encrypted, and a message says why. When a safety copy is deleted
  from the Delete menu while its encrypted original (`backups/<copy>.encrypted-to-wipe`) was still
  waiting to be wiped because another program held it, the next start overwrites that original with
  zeros and deletes it too (before, every start stopped on it). The rollback journal SQLite leaves
  beside an encrypted data file when a write is cut off (`dotami.db-journal`, encrypted like the file)
  is rolled back by SQLite at the next start and removed; before, every start stopped on it (a bug on
  main since the data file was first encrypted). Nothing new is kept or sent
  ([`desktop/decrypt-database.mjs`](../desktop/decrypt-database.mjs),
  [database-encryption.md § 15.3](architecture/database-encryption.md)).

- **Bringing set-aside receipts back also brings back an unfinished add, and checks a same-named file in
  `receipts/` before calling a receipt "already back" ([8i], 2026-10-10, second review fix round).** An
  unfinished add (`<name>.partial`, the only copy of a receipt when DotAmi stopped between writing its row
  and renaming it) that *Start a new key* set aside is now brought back like any receipt, checked against
  its `Receipt` row and written as `receipts/<name>` with the current key; before, it was left in the
  set-aside folder without a word. When a file with a set-aside receipt's name is already in `receipts/`,
  the main process now reads it whole and opens it with the current key, in memory only, to check it
  against its row; only then does the page say the receipt is already back. It reads the key id of every
  set-aside `receipts.key` (not the key itself, when Windows won't open it) to say where a receipt's key
  file is. It removes a leftover `receipts/<name>.encrypting` of an earlier press (DotAmi's own encrypted
  temporary file) before writing that receipt again. Nothing new is kept, and nothing is sent anywhere
  ([`desktop/receipt-bring-back.mjs`](../desktop/receipt-bring-back.mjs)).
- **The list of set-aside receipts reads their records, and a folder Delete still owes is never offered
  (listed with a line saying an earlier Delete is still clearing it) ([8i], 2026-10-10, review fix
  round).** To offer *Bring these receipts back* only for receipts that
  could come back, the desktop app's main process now also reads the `Receipt` table (read-only) when the
  page asks for the list, and checks whether a file of the same name is already in `receipts/`. It
  remembers, in memory only and until it closes, which set-aside files a press found changed (their
  path, size and time), so they aren't offered again. A folder named in the wipe-pending note (an
  earlier Delete that hasn't finished) is never offered, and the button refuses it, so receipts Delete
  said were gone can't come back before the wipe finishes. The page gets counts, never a key. Nothing new
  is kept on the disk, and nothing is sent anywhere
  ([`desktop/receipt-bring-back.mjs`](../desktop/receipt-bring-back.mjs)).
- **Set-aside receipts can come back into the receipts folder ([8i], 2026-10-10).** In the desktop app,
  once Windows can open the old key of receipts *Start a new key* set aside in
  `backups/receipts-locked-<time>/` again, *Bring these receipts back* opens each with that key in the main
  process's memory, checks it against its `Receipt` row (size and SHA-256), locks it again with the current
  key, writes it into `receipts/` (through `<name>.encrypting`, removed by the next start if left behind)
  and only then removes the set-aside copy; the old key file stays in that folder
  ([`desktop/receipt-bring-back.mjs`](../desktop/receipt-bring-back.mjs)). Nothing is decrypted onto the
  disk. No new table, column, file kind or browser-storage key; the log gets counts only. A copy run from
  source can't do it and says so. Listed in [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)
  (`FOLDERS`: the receipts folder, the safety copies folder and the receipts key). Tested by
  [`tests/receipt-bring-back.spec.ts`](../tests/receipt-bring-back.spec.ts) and the desktop test.
- **The "wipe pending" note can also name set-aside receipt folders ([8i], 2026-10-10).** When Delete is
  asked to clear the receipt folders set aside in `backups/` (below, *How to remove it*), the note it
  leaves beside the data file until the work is done lists those folders' names (`receiptFolders`:
  `receipts-locked-<time>`, `receipts-before-restore-<time>`) beside the safety copies' names. Still DotAmi's
  own names and a date, nothing of the person's
  ([`desktop/wipe-pending.mjs`](../desktop/wipe-pending.mjs)). No new table, column, file or
  browser-storage key; the desktop log's wipe lines gain a count of folders, never a name.
- **The data file is encrypted in the desktop app ([8i]).** The same rows as before, in `dotami.db`,
  now encrypted page by page (ChaCha20-Poly1305) with a 256-bit key, and its safety copies in
  `backups/` with the same key. One new file, **`database.key`** beside it: the key wrapped by
  Windows' per-user protection (Electron's `safeStorage`), with the key's id; the key itself is
  written nowhere else, never in a backup or the log ([`desktop/database-key.mjs`](../desktop/database-key.mjs)).
  While a file is being encrypted, **`database-encrypting.json`** holds which of DotAmi's own files
  and the step (no data of the person's), and `dotami.db.encrypting` (the encrypted copy being made) and
  `dotami.db.plain-to-wipe` (the whole data file, unencrypted, until it is wiped) normally exist for
  moments; a plain copy another program holds stays until a later start can wipe it, Settings counts it
  meanwhile, and no other file is encrypted until it is gone. The plain file is overwritten with zeros, then deleted; on a solid-state disk
  that doesn't promise the old bytes are physically gone, and copies Windows or a synced folder made
  before aren't changed (said in Settings). A copy run from source keeps the file plain and says so.
  Listed in [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) (`FOLDERS`).
- **No answer from DotAmi's API is kept in a cache on the disk any more ([8i]).** Every `/api/…`
  answer is sent `Cache-Control: no-store` ([`next.config.mjs`](../next.config.mjs)); before, the
  desktop window's Chromium could keep one (a statement's words were found in the `Cache` folder in the
  data folder). The desktop app clears that cache once when it first encrypts the data file.

- **Start a new key moves locked receipts aside, never deletes them ([8i], 2026-10-09).** While the
  desktop app can't open the receipts' key, the person may press *Start a new key…* (asked twice). The
  server then moves every receipt file locked with a key it can't open, and `receipts.key`, into a new
  folder beside the data file, `backups/receipts-locked-<time>/`
  ([`desktop/receipt-key.mjs`](../desktop/receipt-key.mjs) `setAsideLockedReceipts`,
  [`lib/expenses/receipts/new-key.ts`](../lib/expenses/receipts/new-key.ts)), and the next start makes a
  new key as for a missing key file. The `Receipt` rows stay in the data file (their size and SHA-256
  are what the files must match if the old key comes back). No new table, column or browser-storage
  key; the log gets a count only. *What DotAmi knows about you* names the new folder under the safety
  copies and the key file. Tested by [`tests/receipt-key.spec.ts`](../tests/receipt-key.spec.ts),
  [`tests/receipt-new-key.spec.ts`](../tests/receipt-new-key.spec.ts),
  [`e2e/receipt-new-key.spec.ts`](../e2e/receipt-new-key.spec.ts) and the desktop test.

- **HEIC photos as receipts ([8i], 2026-10-09).** A receipt may now also be a HEIC photo (what
  iPhones save), kept exactly as given under a `.heic` name in the same `receipts/` folder, with the
  same 10 MB and pixel caps, encrypted in the desktop app like every receipt (a `.heic` file is one of
  the receipt names the first-start pass and backups go by), backed up, removed and deleted like every
  receipt. DotAmi keeps no converted or decoded copy: the picture exists in the window only while it
  is shown. No new table,
  column or browser-storage key (the `Receipt` row's type is `image/heic`). In the desktop app,
  `logs/server.log` gains at most one line a session when the graphics process stops, or a HEIC can't be
  drawn, saying HEIC receipts won't be drawn until restart (with Electron's one-word reason, such as
  `crashed`; nothing about the receipt). [`lib/expenses/receipts/heic/`](../lib/expenses/receipts/heic/),
  [`desktop/main.mjs`](../desktop/main.mjs); tested by
  [`tests/expenses-receipts.spec.ts`](../tests/expenses-receipts.spec.ts) and
  [`tests/heic-container.spec.ts`](../tests/heic-container.spec.ts).

- **Two more facts on a figure** ([8f]): `Figure.taxYear`, the tax year a T2125 total is for, and
  `Figure.formLine`, the form and line it was read from ("T2125 8299"). Both are empty for every
  figure that existed before, and for revenue figures; a typed T2125 total has a tax year and no form
  line; only a figure read from a tax return may carry a form line, so "as printed on your return"
  is never said of one that wasn't. Four new kinds of figure: business gross income, total expenses,
  net income before adjustments and net income. They sit in the same table and are removed the same
  way as every other figure; "What DotAmi knows about you" lists these figures but does not show their
  tax year and form line yet (a later step) ([`prisma/migrations/20261010120000_figure_tax_line`](../prisma/migrations/20261010120000_figure_tax_line/migration.sql),
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)). Nothing new leaves the computer.

- **A return PDF the person drops ([8f], *Add from last year's return*): nothing is kept.** The
  file is read in memory inside the app's window, in a worker of DotAmi's own
  ([`lib/figures/return/`](../lib/figures/return/)); its bytes move into that worker, pdf.js's
  copy is destroyed after each read, and the worker stops when the panel closes. Only lines 8299,
  9368, 9369 and 9946 of each T2125 and their pages are shown; nothing is proposed, written to the
  database or the disk, or logged, and there is no new table, column or browser-storage key.
  Tested by [`tests/figures-return-read.spec.ts`](../tests/figures-return-read.spec.ts).

- **A GnuCash book the person drops ([8h], *Add from a file*): only the totals they agree to are
  kept.** The book's bytes move into the books worker, which holds on to nothing once it has
  answered and is stopped when the panel closes
  ([`lib/figures/books/read-book.ts`](../lib/figures/books/read-book.ts)); its accounts and posted
  lines live only in the open panel, and which accounts were ticked is not remembered. The
  monthly totals the person reviews and agrees to are stored as figures (the existing `Figure`
  table) with the new source kind `books`, the book's file name as the source's name and how many
  lines were added. No new table, column or browser-storage key; nothing from the book is logged.
  Tested by [`tests/figures-books-review.spec.ts`](../tests/figures-books-review.spec.ts) and the
  browser test in [`e2e/app.spec.ts`](../e2e/app.spec.ts).

- **The desktop app's log (`logs/server.log`) now keeps why a start stopped.** Every line is
  written to the disk at once ([`desktop/log.mjs`](../desktop/log.mjs)), so a start that is ended
  or fails part-way still leaves its lines. When the app can't start it writes the message it
  showed the person, which can name the data folder, with the error's name and code; when an
  update to the database file fails it also writes the database's own words about it (which
  update failed and what it objected to, such as a table or a column), never what the person
  typed or an amount. A start made by the updater says so on its first line. Listed on *What
  DotAmi knows about you* ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)); tested by
  [`tests/desktop-startup-log.spec.ts`](../tests/desktop-startup-log.spec.ts). If the log can't
  be opened, the app starts without it.
- **A calendar file, only where the person saves it.** *Add to my calendar* on the settings page
  builds a calendar file (`.ics`) inside the page from the ticked Figure reminders boxes
  ([`lib/figures/calendar.ts`](../lib/figures/calendar.ts),
  [`lib/utils/save-file.ts`](../lib/utils/save-file.ts)). It holds only general words (*"Bring
  your DotAmi figures up to date"*) and one repeating date per box: no amounts, no idea names, no
  figures. Each event's ID is a random UUID made new for every file, so nothing in it identifies
  the person or the computer. DotAmi keeps no copy and no new table, column or browser-storage
  key. In the desktop app, a download refused because it didn't come from DotAmi's own page adds
  one line to `logs/server.log` naming nothing but the refusal
  ([`desktop/main.mjs`](../desktop/main.mjs), `saveDownload`).
- **Typed expense records ([8i], the *Your expenses* page, `/expenses`).** The `Expense` table
  gains: an idea that may be empty ("not attached yet"), the person's own business share (a whole
  percent, kept beside the full amount), a refund's link to the purchase it came from, the GST/HST
  part and a credit note's details. Records the person types stay in that window only (not in the
  data file, not in browser storage) until *Agree to all*; closing the window forgets them. There
  is no field for a bank or card number. The database update rebuilds this one table and nothing
  else ([`prisma/migrations/20261008120000_expenses_typed`](../prisma/migrations/20261008120000_expenses_typed/migration.sql),
  tested by [`tests/desktop-migrate.spec.ts`](../tests/desktop-migrate.spec.ts)).
- **Deleting an idea keeps its expense records** (the maintainer's decision of 2026-10-08). The
  database clears each record's idea instead of deleting the record (`onDelete: SetNull` in
  [`prisma/schema.prisma`](../prisma/schema.prisma)), so the records stay in DotAmi's data file
  on this computer as "not attached yet", with their refund links. *What DotAmi knows about you*
  keeps counting them under *Your expense records*, and the Expenses page lists them under *Not
  attached to an idea yet* ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `DELETE_MENU`
  `keeps`; tested by [`tests/privacy-delete.spec.ts`](../tests/privacy-delete.spec.ts)). Records
  the person turned down are kept and counted the same way but, as before, no list shows them; the
  Delete menu's warning says so, because its "N stay" count includes them.
- **Receipt files ([8i], *Add a receipt* on the Expenses page).** A copy of each receipt the
  person adds to an agreed expense record, exactly as given (whatever is printed on it, such as the
  last digits of a card or a name and address, is in the copy), in a new `receipts/` folder beside the
  data file: `<data folder>/receipts/` in the desktop app, `prisma/receipts/` beside a copy run from
  source. DotAmi names each file itself (32 random hex characters and the extension of the type it
  read from the bytes); the person's file name is never sent or kept. Only JPEG, PNG, WebP and PDF
  (and HEIC, since the HEIC entry at the top of this section), decided from the file's first bytes; at most 10 MB; a picture at most 50 megapixels. A new `Receipt`
  table describes each file: its record, type, size, SHA-256 and the day it was added
  ([`lib/expenses/receipts/`](../lib/expenses/receipts/),
  [`prisma/migrations/20261008180000_receipts`](../prisma/migrations/20261008180000_receipts/migration.sql),
  which adds that one table and touches no other, tested by
  [`tests/desktop-migrate.spec.ts`](../tests/desktop-migrate.spec.ts)). Both are listed on *What
  DotAmi knows about you* ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `TABLES`,
  `FOLDERS`; the folder was added by hand, since no test finds a new folder on its own). The desktop
  app encrypts the copies (the next entry); a copy run from source doesn't, and says so.
  **Backups hold the receipts** (a new backup format, 2): every receipt file the data file describes
  goes into the backup with it, under the same passphrase when the backup is locked (AES-256-GCM over
  the whole stream, the header and its file list included). A restore brings them back, and moves the
  receipts folder that was here into `backups/` (`receipts-before-restore-<time>`) beside the safety
  copy, so it stays on the computer until the person deletes it. Backups made before this (format 1)
  still restore; they hold no receipts ([`desktop/backup.mjs`](../desktop/backup.mjs), tested by
  [`tests/desktop-backup.spec.ts`](../tests/desktop-backup.spec.ts) and
  [`e2e-desktop/desktop.spec.ts`](../e2e-desktop/desktop.spec.ts)). While a restore is being checked,
  the backup's receipts are unpacked into a staging folder beside the data file
  (`restore-staging.db-receipts`), removed if the person cancels or the backup is refused.
- ***Add from a file*'s Refunds / money out column ([8c-3]) keeps nothing.** It is one more
  optional pick on the panel, never pre-filled: no new table, column, file or browser-storage key.
  What leaves the page is unchanged in kind: the monthly totals, now with any picked refunds taken
  off (a month can be below zero), go to the agree prompt as before, and only the ones the person
  agrees to are kept ([`lib/figures/file/totals.ts`](../lib/figures/file/totals.ts),
  [`lib/figures/refunds.ts`](../lib/figures/refunds.ts)).
- ***Add from a file*'s Status column ([8c-3]) keeps nothing.** It is a pick on the panel only,
  like the Type column: no new table, column, file or browser-storage key, and only the monthly
  totals the person agrees to are kept, as before
  ([`lib/figures/file/totals.ts`](../lib/figures/file/totals.ts)).
- **A "wipe pending" note beside the data file, only while a Delete's wipe is unfinished ([8d]).**
  Delete writes `dotami.db.wipe-pending` (named after the data file) just before it deletes and
  wipes, and removes it once the wipe and any safety copies it was deleting are done. It holds the
  time the Delete started and the file names of safety copies still to delete, nothing the person
  typed and no amount ([`desktop/wipe-pending.mjs`](../desktop/wipe-pending.mjs)). While it is
  there, the desktop app finishes the wipe at its next start and writes one or two lines to
  `logs/server.log` saying how many safety copies it deleted, or that the wipe is still owed with
  the error's code only. Listed on *What DotAmi knows about you*
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)).
- **Delete ([8d]) keeps nothing else new.** No new table, column or browser-storage key; its one
  new file is the "wipe pending" note above, and only while a wipe is unfinished. After
  deleting it rebuilds the data file (SQLite's `VACUUM`) so the deleted rows can't be read back out
  of its free space ([`lib/privacy/delete.ts`](../lib/privacy/delete.ts)). A failed delete or wipe
  adds one line to the log with only the error's name and code, never what was deleted.
- **Bank and card accounts ([8g]): a new table, `SourceAccount`, empty until the statement screen
  lands.** Each row holds the person's own name for an account ("Business chequing", "Visa ending
  1234"), which of the statement warning's three buttons they pressed, the day they agreed, and the
  day they took it back. Never an account, card, bank, branch or transit number, a file name, or a
  scrambled copy (hash) of any of them: a name with a run of four or more digits is refused unless
  it is "ending" and four digits at the end, counting digits split by anything but a letter (spaces, dashes, commas, brackets, accent marks), and digits
  of any script, as one run ([`lib/figures/source-account-name.ts`](../lib/figures/source-account-name.ts)).
  "Always allow every account" will be kept as the moment it was pressed, inside the
  `bank-records` setting (the `Setting` table). Nothing can add an account yet: the setting stays
  *planned* and the route refuses while it is
  ([`lib/figures/source-accounts.ts`](../lib/figures/source-accounts.ts)). Listed on *What DotAmi
  knows about you*, which counts the accounts and never shows their names
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)); tested by
  [`tests/bank-sources.spec.ts`](../tests/bank-sources.spec.ts).
- **Receipt files are encrypted in the desktop app ([8i], decided 2026-10-09).** Each file in
  `receipts/` is AES-256-GCM-encrypted with one random key per data folder, the file's id
  authenticated with it ([`desktop/receipt-crypto.mjs`](../desktop/receipt-crypto.mjs)). The key is
  kept only in a new file beside the data file, `receipts.key`, wrapped by Electron's `safeStorage`
  (DPAPI for the person's Windows account; Electron keeps its own DPAPI-protected key in the data
  folder's `Local State` file); the file also holds the key's id (the first 8 bytes of its SHA-256,
  not secret) ([`desktop/receipt-key.mjs`](../desktop/receipt-key.mjs)). The key is never written
  anywhere else: not in the data file, not in a backup, not in the log. While the app runs it is in
  the memory of its main process and its server, which gets it in its environment and removes it
  from there on first read ([`lib/expenses/receipts/lock.ts`](../lib/expenses/receipts/lock.ts)).
  The key file is written only once Electron's own key is in `Local State` (Chromium writes it about
  ten seconds after start), so the very first start of a new data folder waits about that long.
  Receipts kept before this version are encrypted at the first start, crash-safe, including the
  receipts folders earlier restores moved into `backups/`. A key file Windows can't open, when no
  receipt is encrypted, is moved to `backups/receipts-key-unreadable-<time>.key` (never deleted)
  and a new one made; while any receipt is encrypted, a key file that can't be opened, a missing
  `receipts.key` or a key store that isn't available changes nothing on the disk and makes no key, and
  the pages say so in amber. A restore whose last step fails puts the old key file back. **Not encrypted:** the data file itself (every expense record, and each
  receipt's kind, size, fingerprint and day added), the safety copies, the log, and a copy run from
  source, which has no key store and keeps receipts plain; Settings and *What DotAmi knows about you*
  say each. Listed in [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `FOLDERS`
  (`receipts-key`). *What DotAmi knows about you* now reads the first few bytes of each receipt file
  (never more) to count how they are kept. Design and threat model:
  [expense-records.md § 9](architecture/expense-records.md#9-encrypting-the-receipts-the-design-2026-10-09).
  **Backups** hold each receipt's own bytes, decrypted, so they restore on another computer; a
  restore encrypts them with that computer's key as they are unpacked, so nothing is staged
  unencrypted. The backup format is unchanged.

### What leaves the computer, and to whom

- **Showing a HEIC receipt sends nothing off the computer.** DotAmi's own reader opens the photo in a
  worker under the same no-connection policy as the PDF viewer's, and the picture data inside goes,
  through the browser's video decoder, to this computer's graphics driver (or, on a Mac, the operating
  system's decoder), which decodes it on the graphics chip
  ([`lib/expenses/receipts/viewer/draw-heic.ts`](../lib/expenses/receipts/viewer/draw-heic.ts); the
  path in full is in [the decoder review](connectors/heic-decoder-review.md#corrections-from-the-double-check-2026-10-09)).
  The worker's policy is unchanged; the browser tests check the viewer makes one request, to DotAmi's
  own server ([`e2e/receipt-viewer.spec.ts`](../e2e/receipt-viewer.spec.ts)).

- **The return reader sends nothing.** pdf.js is given the PDF's bytes, never an address, and
  its own data-file fetches are switched off (`PDF_OPTIONS` in
  [`lib/figures/return/extract.ts`](../lib/figures/return/extract.ts)). The worker it runs in
  is served with its own policy that refuses every connection, DotAmi's own server included
  ([`next.config.mjs`](../next.config.mjs), `workerPolicy`); the browser test tries a fetch from
  inside the worker and the browser refuses it ([`e2e/app.spec.ts`](../e2e/app.spec.ts)).

- **The books reader sends nothing out.** Its worker runs under the same policy, and the browser
  test checks a fetch from inside it is refused. The one request is from DotAmi's page to
  DotAmi's own server, `POST /api/figures/propose`, carrying only the monthly totals, the file's
  name and line counts: never an account name, a transaction or the book
  ([`e2e/app.spec.ts`](../e2e/app.spec.ts) checks every request the page makes).

- **Nothing new is sent by DotAmi.** The calendar file is made in the page and saved by the
  browser or the desktop app; the browser test checks the click makes no request
  ([`e2e/app.spec.ts`](../e2e/app.spec.ts)). If the person imports it into a calendar that syncs
  online, the event text and dates go to the company that runs that calendar; the page says so.

- **The Expenses page sends nothing out.** Its requests go to DotAmi's own server; only an idea's
  id goes in an address, never who was paid, what for or an amount
  ([`app/api/expenses/route.ts`](../app/api/expenses/route.ts)).
- **The expense list can now be read whole.** `GET /api/expenses` with no idea named returns every
  record the page would list (all except turned-down ones), attached to an idea or not: who was
  paid, what for, the amount, the address and GST/HST number. Before, it needed `?venture=<id>`
  and returned one idea's records. Like the other read routes, it answers any program on this
  computer that passes the Host check; that is the same trust as the data file itself, and the
  figures list route still answers one idea at a time
  ([`docs/architecture/figures-privacy-review.md`](architecture/figures-privacy-review.md), "Any
  program on the computer that calls the API").
- **A receipt goes nowhere but DotAmi's own server.** The window sends its bytes as base64 to
  `POST /api/expenses/receipt` on this computer; no address carries anything about it, the file's
  name is not sent, and no route sends a receipt's bytes back out
  ([`app/api/expenses/receipt/route.ts`](../app/api/expenses/receipt/route.ts)). The record list
  (`GET /api/expenses`, which any program on the computer can call, agents included) does say
  whether a record has a receipt, and its kind, size and day added; never its bytes, its
  fingerprint, its id or where it is ([`lib/expenses/store.ts`](../lib/expenses/store.ts)
  `rowToExpense`).
- **Showing a receipt sends nothing out.** *Show receipt* asks DotAmi's own server for the bytes
  (`POST /api/expenses/receipt/file`, page-only), shows a picture from a `blob:` address of the page's
  own, and draws a PDF in a worker whose policy refuses every connection; nothing a PDF asks for (a
  link, a form submit, a font, a picture) is fetched, and its JavaScript never runs
  ([`lib/expenses/receipts/viewer/`](../lib/expenses/receipts/viewer/), tested with hostile files by
  [`e2e/receipt-viewer.spec.ts`](../e2e/receipt-viewer.spec.ts)).
- **Delete sends nothing out.** Its one request goes from DotAmi's page to DotAmi's own server
  (`POST /api/your-data/delete`) and carries only the ticked kinds and the counts the person saw
  ([`app/api/your-data/delete/route.ts`](../app/api/your-data/delete/route.ts)).

- **The bank and card accounts list sends nothing out.** Its requests go from DotAmi's page to
  DotAmi's own server (`GET` and `POST /api/figures/bank-sources`, `POST
  /api/figures/bank-sources/retire`) and carry only an account's name, which button was pressed and
  an id; any other caller, an agent included, is refused
  ([`app/api/figures/bank-sources/route.ts`](../app/api/figures/bank-sources/route.ts)).

- **Running DotAmi from its source code no longer reports to Next.js or Prisma through the
  project's own commands.** `npm run dev`, `npm run build`, `npm run start` and `npm run lint` now
  start Next.js with `NEXT_TELEMETRY_DISABLED=1` ([`scripts/next.mjs`](../scripts/next.mjs)), so
  Next.js no longer sends its anonymous usage counts to Vercel (`telemetry.nextjs.org`). The
  `prisma:*` scripts already switched off Prisma's check-in (`checkpoint.prisma.io`) since 0.2.0;
  both now share one switch, [`scripts/telemetry-off.mjs`](../scripts/telemetry-off.mjs), which
  sets both variables. CI already set both. Tested by
  [`tests/dev-telemetry.spec.ts`](../tests/dev-telemetry.spec.ts).
- **Still sent when running from source**, because DotAmi's scripts can't reach it:
  - `npx next …` or `npx prisma …` typed by hand, unless the variables are set in the shell.
  - `npm ci` runs `prisma generate` once on its own (the `postinstall` step of `@prisma/client`),
    which checks in with Prisma unless `CHECKPOINT_DISABLE=1` is set in the shell first.
  - `npm run dev` asks npm's registry (`registry.npmjs.org`) which Next.js version is newest each
    time it starts, to warn about an old version. No setting turns this off
    (`node_modules/next/dist/server/dev/hot-reloader-webpack.js`, `getVersionInfo`, read
    2026-10-08). npm sees the computer's internet address; nothing of the person's is sent.
  - Installing (`npm ci`) downloads packages from npm's registry and Prisma's engine files from
    Prisma's server, as any install does.
- None of this applies to the installed desktop app: it runs Next.js's built server and the Prisma
  client, but not `next dev`, `next build`, `next lint` or the Prisma command-line tool, and it
  starts its server with `NEXT_TELEMETRY_DISABLED=1` ([`desktop/main.mjs`](../desktop/main.mjs)).
- **Encrypting the receipts sends nothing anywhere ([8i]).** The key is made with Node's own
  `crypto.randomBytes` and wrapped by Windows on this computer; nothing about it, or any receipt, is
  sent. The privacy scan finds no new request.

### Packages that ship

- **`better-sqlite3-multiple-ciphers` 13.0.3 and `@prisma/adapter-better-sqlite3` 6.19.3, pinned
  exactly ([8i]).** The database now reads and writes through Prisma's adapter and this package:
  SQLite 3.53.4 with SQLite3 Multiple Ciphers 2.4.0, an encryption extension, as one prebuilt file for
  each kind of computer (MIT; the C code it is built from is public domain, MIT, BSD-3-Clause and
  CC0-or-Apache-2.0, with no LGPL or GPL; its notices are copied into `THIRD-PARTY-NOTICES.txt` from the
  C source, word for word, by [`desktop/notices.mjs`](../desktop/notices.mjs)). Network: none found
  (its JavaScript requires only node's `fs`, `path` and `util`; the Windows file imports only
  `node.exe` and `KERNEL32.dll`); no install script, and it isn't compiled when it installs (the
  lockfile keeps its `"gypfile": false`, which `npm ci` would otherwise lose; compiling would download
  Node's headers). `package.json` names it `better-sqlite3`, the
  name the adapter loads, and [`tests/database-package.spec.ts`](../tests/database-package.spec.ts)
  fails if the real `better-sqlite3` (no encryption, and a download when it installs) is ever
  installed instead. The desktop app's server carries only the Windows x64 file (2.4 MB; the other
  seven are left out by [`desktop/left-out.mjs`](../desktop/left-out.mjs)). Reviewed 2026-10-09
  ([the review](connectors/better-sqlite3-multiple-ciphers-review.md)); listed in
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) (`DEPENDENCIES`). **Nothing is encrypted
  by this change**, and nothing new is kept or sent: the same file holds the same rows, dates stored
  the same way ([`tests/db-dates.spec.ts`](../tests/db-dates.spec.ts)). The adapter's debug output
  prints query values when the `DEBUG` environment variable names it: the desktop app removes `DEBUG`
  from its server's environment ([`desktop/main.mjs`](../desktop/main.mjs) `serverEnv`;
  `e2e-desktop/desktop.spec.ts` checks the log).
- **HEIC photos add no package.** The container reader is DotAmi's own code; the decoder is the
  graphics driver's, reached through Chromium's WebCodecs, which Electron already ships. Not new: the
  Electron build DotAmi has always shipped includes Chromium's HEVC parser and hardware-assist decoding
  code, and ffmpeg with H.264 and AAC; whether that raises a patent question before DotAmi is sold is
  listed for a lawyer in [the decoder review](connectors/heic-decoder-review.md#questions-for-a-software-patent-lawyer-before-dotami-is-sold).

- **`pdfjs-dist` 6.4.299 (Mozilla's pdf.js), pinned exactly.** Apache-2.0. It can reach the
  network (a PDF, character maps, fonts and decoders from addresses it is given, and its own
  worker script); DotAmi gives it no address, turns its data-file fetches off and runs it in the
  worker that can't connect. It is bundled into the page's own script files, not copied into the
  desktop app's server. Reviewed 2026-10-08
  ([`docs/connectors/pdf-reader-review.md`](connectors/pdf-reader-review.md)); listed in
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) (`DEPENDENCIES`, `LIBRARY_IMPORTS`).
- **No package added or removed; the installer now carries a list of them.** `THIRD-PARTY-NOTICES.txt`
  (beside `DotAmi.exe`, and in the server's folder) names every package, font and piece of bundled
  code by others that ships, with its version, licence and licence text, written from the packages
  at build time ([`desktop/notices.mjs`](../desktop/notices.mjs)); the new `/licences` page and
  Help → Licences show it. It is a text file the app reads from its own folder: nothing is kept
  about the person, nothing is sent, and the page asks nothing. The list also shows what the
  installer already carried without being named before, among them TypeScript and the image
  library sharp (with libvips, LGPL-3.0-or-later) that Next's file tracer copies into the server.
- **Ten packages removed from the desktop app's server; nothing added.** The build now deletes
  sharp, its prebuilt builds with libvips (`@img/sharp-win32-x64`, `@img/sharp-wasm32` and, on other
  systems, `@img/sharp-libvips-*`), `@img/colour`, `detect-libc`, `@emnapi/runtime`, `typescript`,
  `source-map-support`, `buffer-from` and `source-map` from the server it ships
  ([`desktop/left-out.mjs`](../desktop/left-out.mjs), [`desktop/build.mjs`](../desktop/build.mjs)):
  Next's file tracer copied them in, but only Next's image optimiser loads sharp and only Next's
  build loads TypeScript, and the rest are what those two pull in. The desktop build switches the
  image optimiser off ([`next.config.mjs`](../next.config.mjs)), so `/_next/image` answers 404. The
  server is 89.1 MB → 59.4 MB, the installed app 476.7 MB → 446.8 MB and the installer
  133.8 MB → 126.1 MB (0.2.1 built on Windows, 2026-10-08). The notices file drops their entries
  (183 → 172, semver with them: only sharp named it), and with them the only LGPL-licensed code it
  listed. The build stops if the app's own server code or a
  package that stays needs one of them; `e2e-desktop/desktop.spec.ts` fails if one comes back into
  the built or packaged server, and drives the app without them. A copy run from the source code
  still installs sharp with Next, as before.
- **No new package for encrypting the receipts ([8i]).** It uses Node's own `crypto` (AES-256-GCM,
  SHA-256, random bytes) and Electron's own `safeStorage`, both already in the app.

### New powers or permissions

- **The window can ask the desktop app about set-aside receipts, and to bring them back ([8i],
  2026-10-10).** The window's bridge ([`desktop/window-preload.cjs`](../desktop/window-preload.cjs)) gains
  two calls, `listSetAsideReceipts` and `bringBackReceipts(folder)`, five in all. The main process answers
  only DotAmi's own window showing one of its own pages, only while this start's receipts key is open, and
  for the second only a folder named exactly as Start a new key names it, directly inside a real backups
  folder (never a link or junction), only while the app isn't closing and only when the data file can be
  read; otherwise it refuses and moves nothing. The main process now also asks Windows to open old key
  files found in `backups/receipts-locked-…/` (the same per-account protection as `receipts.key`), and
  reads the `Receipt` table read-only. The page gets back folder paths, counts and DotAmi's own file
  names, never a key. Nothing is sent anywhere.
- **The desktop app can restart itself after *Start a new key* ([8i], 2026-10-10).** The window's bridge
  ([`desktop/window-preload.cjs`](../desktop/window-preload.cjs)) gains a third call, `restartForNewKey`.
  The main process restarts only when the call comes from DotAmi's own window showing one of its own
  pages, this start couldn't open the receipts' key (the state the button shows in), no locked receipt
  is left in the receipts folder, and the app isn't already closing; otherwise it refuses and changes
  nothing ([`desktop/receipt-key.mjs`](../desktop/receipt-key.mjs) `restartForNewKey`). It restarts the
  same app on the same data folder (Electron's `app.relaunch`, as a restore already does); nothing is
  sent anywhere, and the log line says only that it restarted, or which rule stopped it.
- **Delete can now delete files in folders inside `backups/` ([8i], 2026-10-10)**: the receipt folders
  DotAmi set aside there, only with DotAmi's own names, never through a link or junction, and inside
  them only the files DotAmi put there (receipt files, unfinished writes of one, `receipts.key`); an
  emptied folder is removed, and a folder still holding the person's own files stays
  ([`desktop/wipe-pending.mjs`](../desktop/wipe-pending.mjs) `deleteSetAsideReceiptFolders`).

- **A page-only route that moves receipt files ([8i]).** `POST /api/expenses/receipt/new-key`
  ([`app/api/expenses/receipt/new-key/route.ts`](../app/api/expenses/receipt/new-key/route.ts)) answers
  only DotAmi's own window (an agent or another program gets 403 and nothing moves), reads its body
  through `readJsonWithLimit`, needs `{ giveUp: true }`, and does anything only while the receipts' key
  can't be opened. It moves files within the data folder; it deletes nothing and sends nothing.
- **A second, small window at a first start ([8i]).** "Preparing DotAmi…"
  ([`desktop/preparing.html`](../desktop/preparing.html)) is a local page with no script and a
  Content-Security-Policy of `default-src 'none'`, listed with the app's other local loads in
  [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `LOCAL_REQUESTS`. It shows nothing of the
  person's and reaches nothing.
- **The receipt viewer can start a third worker of DotAmi's own, for HEIC photos**, under the same
  no-connection policy ([`lib/expenses/receipts/viewer/heic-picture.worker.ts`](../lib/expenses/receipts/viewer/heic-picture.worker.ts)),
  and through it ask the computer's graphics chip to decode the photo, only when the person clicks
  *Show receipt*. The desktop window gains a preload ([`desktop/window-preload.cjs`](../desktop/window-preload.cjs))
  that gives DotAmi's pages two calls and nothing else ("has a HEIC failed, or the graphics process
  stopped, since DotAmi started?" and "a HEIC just failed"), believed only from DotAmi's own window; the
  main process now listens for the graphics process stopping (`child-process-gone`). The window stays
  sandboxed, and a test fails if anything turns a sandbox off
  ([`tests/desktop-sandbox.spec.ts`](../tests/desktop-sandbox.spec.ts)).

- **The page can start one worker of DotAmi's own, the return reader's.** It gets no new
  reach: DotAmi's static script files now carry a policy (`default-src 'none'; script-src
  'self'`) that lets such a worker load DotAmi's own scripts and connect nowhere
  ([`next.config.mjs`](../next.config.mjs)). No worker loaded from those files before.

- **A second worker, the books reader's ([8h]),** under the same policy, so it connects nowhere
  either (the browser test tries a fetch from inside it and the browser refuses it,
  [`e2e/app.spec.ts`](../e2e/app.spec.ts)). It reads a GnuCash book and is stopped after a
  minute, or when the panel closes ([`lib/figures/books/read-book.ts`](../lib/figures/books/read-book.ts)).

- **The desktop app can save a file the page makes, where the person picks.** A file made in the
  page (the calendar file, a playbook) opens DotAmi's own Save dialog with the file's name and
  type; only DotAmi's own pages can start a save, and any other download is cancelled without a
  dialog ([`desktop/main.mjs`](../desktop/main.mjs), `saveDownload`; tested by
  [`e2e-desktop/desktop.spec.ts`](../e2e-desktop/desktop.spec.ts)). Before this, Electron's
  built-in dialog handled a playbook save.

- **Attaching an expense record to an idea, or moving it, answers only to DotAmi's own page**
  (`POST /api/expenses/attach`, like agree, take back and turn down), never an agent
  ([`app/api/expenses/attach/route.ts`](../app/api/expenses/attach/route.ts)).
- **DotAmi's server can now write files beside the data file, and delete them**, but only the
  receipt files it named itself: adding and removing a receipt answer only DotAmi's own page, never an
  agent (`refuseUnlessFromAppPage`), and the sweep that removes receipt files no record describes
  never touches a file it didn't name ([`lib/expenses/receipts/store.ts`](../lib/expenses/receipts/store.ts),
  tested by [`tests/expenses-receipts.spec.ts`](../tests/expenses-receipts.spec.ts)). The server stores
  a receipt's bytes and never decodes or runs them; for a HEIC photo it reads the container's
  structure with DotAmi's own bounded reader to learn the picture's size, and nothing more.
- **The page can start a second worker of DotAmi's own, the receipt viewer's**, which runs pdf.js
  to draw a PDF receipt's pages, under the same no-connection policy as the return reader's
  ([`lib/expenses/receipts/viewer/pdf-pages.worker.ts`](../lib/expenses/receipts/viewer/pdf-pages.worker.ts),
  listed in `LIBRARY_IMPORTS`). Reading a receipt's bytes answers only DotAmi's own page, never an
  agent, and the page's policy now refuses frames (`frame-src 'none'` in
  [`middleware.ts`](../middleware.ts)), so no receipt can reach Chromium's built-in PDF viewer.
- **DotAmi can now erase data from its own file.** The Delete button on *What DotAmi knows about
  you* empties the ticked kinds (ideas with their links, map progress and figures, keeping their
  expense records as "not attached yet"; figures; expense records; every statement at once;
  settings). Only DotAmi's own page can ask for
  it: the route refuses any other caller, an agent included
  ([`app/api/your-data/delete/route.ts`](../app/api/your-data/delete/route.ts),
  `refuseUnlessFromAppPage`; tested by [`tests/privacy-delete.spec.ts`](../tests/privacy-delete.spec.ts)).
  Statements still can't be edited or deleted one at a time.
- **The desktop app uses Windows' per-account protection for one secret ([8i]).** `safeStorage`
  (DPAPI) wraps the receipts' key at the first start and unwraps it at each start. On Windows this
  asks nothing of the person. (On a Mac, Electron uses the Keychain, which can ask the person to allow
  it; there is no Mac build.) No other new power: the server still can't reach anything new.

### What the person must agree to

- **A brand-new data folder is asked before its data file is locked ([8i], 2026-10-10)**, with the same
  window and four buttons as an existing plain file ([`desktop/encrypt-ask.html`](../desktop/encrypt-ask.html));
  **Back up first…** is shown turned off, with the line "There's no data file yet, so there's nothing to
  back up." (until the review of 2026-10-10: "This is a new data folder, so there's nothing to back up
  yet."), and the sentence about copies already made and an old file's bytes is left out (there is none). It isn't asked right after **Start fresh**, whose second question already promised an
  encrypted file, nor when there is no key store.
- **Turning locking off is asked first ([8i], 2026-10-10)**: unticking **Encrypt the data file** in
  Settings while the file is encrypted shows, before anything is saved, "At DotAmi's next start, your
  data file and its safety copies are decrypted, and their key is deleted once nothing is locked with it.
  After that, anyone who can read your data folder, a copy of it, or this computer's disk outside Windows can
  read your ideas, figures, expense records and statements. A copy of the whole data folder holds its own
  copy of the key, so it still opens on your Windows account. Backups you make with File → Back up… stay
  locked with their passphrase either way. Your receipt files keep their own encryption.", with **Go back**
  and **Turn it off**
  ([`components/settings/database-encryption-control.tsx`](../components/settings/database-encryption-control.tsx)).
- ***Bring these receipts back* is asked once ([8i], 2026-10-10)**: a dialog says what happens (each receipt
  opened with its old key, checked against its record, locked again with the current key and put back,
  and only then removed from the set-aside folder), that a receipt whose record was deleted since stays
  and is named, and that the old key file stays. Nothing is given up, so there is no second ask.
- **The restart after *Start a new key* needs no new answer ([8i], 2026-10-10)**: the second ask now says
  that DotAmi then restarts by itself, and after the move the page says "DotAmi will restart now to start
  the new key…" before the restart is asked for.
- **Clearing the set-aside receipt folders is part of the Delete box *Safety copies in the backups
  folder* ([8i], 2026-10-10)**, asked twice like every Delete. While there are any, ticking the box shows
  a warning in amber, again at both asks, that names `receipts-locked-…` and `receipts-before-restore-…`
  and says those receipts can never be opened afterwards, even if the old key comes back
  ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) `SET_ASIDE_RECEIPTS_WARNING`).
- **A passphrase on every backup ([8i]).** File → Back up… asks for one and refuses to go on without
  it (`desktop/passphrase.js`; `writeBackup` refuses an empty one too). The warning stays: "lose it and
  the backup can't be opened — nobody can recover it". Older backups without one still restore.
- **Restoring when the data file's key is lost ([8i])** asks, before anything moves, that the locked
  data file and its key file go to the backups folder and the restored data gets a new key.

- **Before an existing data file is first encrypted ([8i]),** a window says what it protects (an
  administrator account while the person is signed out, a copy of the folder, the disk read outside
  Windows), what it doesn't (anything running as the person; copies already made), that a lost key
  loses everything not in a backup, and that an older DotAmi can't open the file afterwards; with
  **Back up first…**, **Encrypt now**, **Not now** and **Never…** (a second warning first:
  [`desktop/encrypt-ask.html`](../desktop/encrypt-ask.html)). Settings → Data and backups has an
  **Encrypt the data file** switch (on by default; turning it off asks first). A new data folder is
  asked too, with the same window and buttons (**Back up first…** turned off there); until 2026-10-10 it
  was encrypted without asking (*Changed 2026-10-10*, see the first entry under *What DotAmi keeps, and
  where*). The log records that the window was shown and which button was pressed.

- **Giving up receipts locked with a lost key is asked twice ([8i]).** The first ask says that a new
  key can't open them, so they are given up for good unless the old key comes back, that nothing is
  deleted and where they go, and to restore a backup instead if there is one; the second asks again.
  Cancel is focused on both, and cancelling either changes nothing
  ([`components/expenses/start-new-key.tsx`](../components/expenses/start-new-key.tsx)).
- **Adding a HEIC receipt** asks nothing new: the note before *Choose the receipt file* now names HEIC,
  and says some computers can't show one, and that it is kept either way.

- **Reading last year's return needs the person to pick or drop the PDF**, under *Add from last
  year's return*; it only shows lines, so there is nothing to agree to yet. *Close* forgets the
  file.

- **A file with two-digit years needs one answer before any totals show** ([8c-3]): "Is 05 the
  year 2005?" on *Add from a file*. The answer only says how to read that file's dates; it is held
  in the panel for that file and never stored, sent or remembered for the next file
  ([`components/ventures/file-drop.tsx`](../components/ventures/file-drop.tsx),
  [`lib/figures/file/preview.ts`](../lib/figures/file/preview.ts)). Every preview now also shows
  the earliest and latest date read, for the person to check before they review the figures;
  agreeing is unchanged.

- **A figure from a GnuCash book needs the same three steps as one from a spreadsheet**: the
  person answers *Accounting software or a spreadsheet you keep*, picks or drops the book, and
  presses *Agree* in the agree prompt after *Review*. The accounts GnuCash marks as income start
  ticked, and every tick is the person's to change before anything is proposed
  ([`components/ventures/books-drop.tsx`](../components/ventures/books-drop.tsx)).

- **The dates must be confirmed before Review** ([8c-3]): on *Add from a file*, the person ticks
  *These dates are right* (or *These months are right*, for a report with the months across the
  top) beside the line saying which dates were read; until then *Review* can't be pressed. The tick
  is emptied whenever another file, date column, date order or century answer changes the dates
  read. It is held in the panel only, never stored, sent or remembered for the next file
  ([`components/ventures/file-drop.tsx`](../components/ventures/file-drop.tsx),
  [`lib/figures/file/preview.ts`](../lib/figures/file/preview.ts) `followDatesCheck`). Nothing new
  is kept or sent; the agree prompt that follows is unchanged.

- **A report with the months across the top asks how it is laid out** ([8c-3]): on *Add from a
  file*, "The file has" (one row per sale, or months across the top), "Month names are in row"
  and "Totals come from" (every row, or one row). Like the other pickers, the answers only say how
  to read that file; they are held in the panel and never stored, sent or remembered for the next
  file ([`components/ventures/file-drop.tsx`](../components/ventures/file-drop.tsx),
  [`lib/figures/file/across.ts`](../lib/figures/file/across.ts)). Only the monthly totals the
  person reviews and agrees to are kept, exactly as before; nothing new is kept or sent. For these
  reports the figures are kept without a row count (one client row goes into every month, so a
  count added up across months would mislead): slightly less is kept, never more.

- **Saving a file in the desktop app needs the Save dialog's answer.** Cancel saves nothing; no
  file is written without the person choosing where. In a browser it is an ordinary download,
  following the browser's own setting.

- **Keeping typed expense records needs *Agree to all N*.** The review lists every typed record,
  ticked; unticked ones stay on the typed list. Records an agent or a file proposes still wait for
  the same click ([`components/expenses/expenses-page.tsx`](../components/expenses/expenses-page.tsx)).
- **Before ideas are deleted, the person is told their expense records stay.** Ticking *Your
  ideas* shows, under the box and again in *Delete these?*, how many expense records stay, that
  they stay as "not attached yet", where they are kept (DotAmi's data file on this computer,
  counted on that page) and how to delete them (tick *Your expense records* too; no single record
  can be deleted yet). That number is checked again when the person confirms: if a record was
  attached to an idea since, nothing is deleted
  ([`components/your-data/delete-menu.tsx`](../components/your-data/delete-menu.tsx),
  [`lib/privacy/delete.ts`](../lib/privacy/delete.ts)).
- **Deleting the safety copies is its own tick-box, with a warning.** It is never ticked for the
  person; the box, the first ask and the second ask each say that afterwards only a backup saved
  somewhere else could bring anything back
  ([`components/your-data/delete-menu.tsx`](../components/your-data/delete-menu.tsx)).
- **Adding a receipt needs the person to choose the file**, after a note that the copy is kept
  exactly as given and what is accepted; a file DotAmi doesn't keep is refused in the window and
  nothing is sent. *Remove receipt* asks once ([`components/expenses/receipt-line.tsx`](../components/expenses/receipt-line.tsx)).
- **Deleting needs two answers.** The person ticks what to delete, then *Delete these?* lists
  every count and *Delete them now?* says it can't be undone, with focus on Cancel. If anything
  changed in the file since the person looked, nothing is deleted
  ([`components/your-data/delete-menu.tsx`](../components/your-data/delete-menu.tsx),
  [`lib/privacy/delete.ts`](../lib/privacy/delete.ts)).

- **Reading a bank or card statement will need two warnings, and their words are now fixed**
  ([8g]; the maintainer's decision, 2026-10-07): the setting's own warning before *Bank and card
  records* is turned on, and before a statement from an account not always allowed, *Before DotAmi
  reads a bank or card statement*, with *Allow once*, *Always allow this account*, *Always allow
  every account* and *Cancel* (`BANK_STATEMENT_WARNING` in
  [`lib/settings/catalog.ts`](../lib/settings/catalog.ts), word for word in Part 1 of
  [settings-and-edge-cases.md](architecture/settings-and-edge-cases.md)). Neither is shown yet: the
  setting stays *planned*, with no switch, until the statement screen exists. Taking an account
  back in Settings asks once (*Yes, take it back* or *Keep it*).

- No change to what needs a click: an update still installs only after *Restart and update*.
  What changed is when the person hears of it: a notice that a new version is downloading now
  appears as soon as one is found, without blocking the app, and the taskbar button shows the
  download's progress ([`desktop/update-notice.mjs`](../desktop/update-notice.mjs), tested by
  [`tests/desktop-update-notice.spec.ts`](../tests/desktop-update-notice.spec.ts)).
- **Nothing new to agree to for encrypted receipts ([8i]).** It is on in the desktop app with no
  choice to make (the maintainer's decision of 2026-10-09); there is no setting.

### How to remove it

- **The data file's key, `database.key` ([8i], 2026-10-10)**, is removed by DotAmi when the person turns
  **Encrypt the data file** off in Settings: the next start decrypts the data file and its safety copies,
  then overwrites the key file with zeros and deletes it, once nothing in the data folder opens with it.
  Copies of the data file alone made while it was encrypted stay encrypted, and can't be opened once the
  key is deleted. A copy of the whole data folder holds its own copy of the key (and of the file Windows
  unwraps it with), so it still opens on this Windows account, whether or not the key here is deleted
  (until the review of 2026-10-10 this line said folder copies couldn't be opened once the key was gone,
  which isn't true of a whole folder). Passphrase-locked backups don't depend on it and restore either way.
  The note `database-turned-off.json` goes with the key.
- **A set-aside folder after *Bring these receipts back* ([8i], 2026-10-10)** keeps the old key file and
  any receipt that didn't come back. The Delete box *Safety copies in the backups folder* still counts it
  and clears it, as before; the receipts that came back are in the receipts folder, removed like any other.
- **A data file whose key was lost ([8i])** is kept in `backups/` as `dotami-locked-<time>.db` (with
  the unreadable key file beside it) after a restore or **Start fresh** (which also moves the receipts
  folder there, as `receipts-before-start-fresh-<time>`); DotAmi never deletes it, and Delete's
  "safety copies" box doesn't match its name: removing it is the person's own act.

- **`database.key` ([8i])** is never removed or replaced by DotAmi while anything is encrypted with
  it; deleting it by hand (or a Windows profile reset) loses everything in the data file except what
  a backup holds, and DotAmi then says so and changes nothing. Delete works on the encrypted file as
  before. *Changed 2026-10-10, see the first entry of this section:* the person can now turn locking
  off in Settings; the next start then decrypts the file and its safety copies, and deletes the key once
  nothing opens with it (until then this line said an encrypted file was never decrypted again).
- **Receipts set aside by Start a new key ([8i])** stay in `backups/receipts-locked-<time>/` until the
  person deletes that folder with DotAmi closed; the Delete menu doesn't reach it (it says so, beside
  the receipts folders a restore moves there). *Changed 2026-10-10, next line.*
- **Delete now reaches the receipts DotAmi set aside ([8i], 2026-10-10).** The box *Safety copies in the
  backups folder* also clears `backups/receipts-locked-<time>/` (Start a new key) and
  `backups/receipts-before-restore-<time>/` (a restore): the files DotAmi put in them are deleted, and an
  emptied folder is removed; a file of the person's in one stays, and so does that folder. A folder that
  can't be cleared yet (another program has a file open) is owed in the wipe-pending note and cleared
  by *Finish it now* or at the desktop app's next start. Files are removed, not overwritten, as with
  every Delete. **Still not reached**, and the menu says so: key files set aside on their own in
  `backups/` (`receipts-key-unreadable-<time>.key`), which hold only a key file that Windows protected
  for the person's account. Tested by [`tests/desktop-wipe-pending.spec.ts`](../tests/desktop-wipe-pending.spec.ts),
  [`tests/privacy-delete.spec.ts`](../tests/privacy-delete.spec.ts), [`e2e/your-data.spec.ts`](../e2e/your-data.spec.ts)
  and the desktop test, which scans every file in the data folder afterwards for byte runs of the
  cleared files.
- **HEIC receipts** are removed like every receipt (*Remove receipt*, or Delete's *Your receipts* /
  *Your expense records*); there is no decoded copy to remove.

- Nothing new to remove: the return reader keeps nothing (above).
- **Expense records:** *Take back* and *Turn down* on the Expenses page stop a record counting but
  keep the row. Deleting ideas keeps them too, as "not attached yet". Only the Delete menu's *Your
  expense records* box removes them, all at once; nothing removes a single record yet.
- Figures agreed from a GnuCash book are ordinary figures: *Retract* on the ideas page and the
  Delete button's "figures" box remove them like any other. Nothing else from the book is kept.
- **Receipts:** *Remove receipt* on a record (agreed or taken back) deletes its row and its file; the
  Delete menu's *Your receipts* box removes them all and keeps the records, and *Your expense records*
  takes the receipts with the records. Deleting ideas keeps both. A file that couldn't be removed at
  once is removed the next time a receipt is added or deleted. A removed file's bytes can stay on the
  disk until written over, which the menu says. The receipts folder a restore moved into `backups/` is
  not touched by Delete, even with *Safety copies in the backups folder* ticked (that box deletes
  only DotAmi's `dotami-before-….db` copies); the menu says so. *Since 2026-10-10 that box clears it
  too (above).*
- **The Delete button on *What DotAmi knows about you*** removes ideas, figures, expense records,
  statements and settings from the data file, then wipes the file's free space; if the wipe can't
  run, the page says so and offers to try again. **What it doesn't reach yet**, and the page says
  each (`NOT_CLEARED_BY_DELETE` in [`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)): the
  safety copies in `backups/`, what the desktop window stored in earlier launches, the log,
  anything that already left the computer, and the disk under the data file. The placeholder
  account (`User`) stays (`KEPT_BY_DELETE`).
- **Delete can now remove the safety copies in `backups/`** (the tick-box *Safety copies in the
  backups folder*). It removes only the files DotAmi names its own copies (`dotami-before-….db`)
  directly in that folder, never a file through a link, and leaves anything else the person put
  there. A deleted copy's file is removed, not overwritten, so the disk can still hold its pieces
  (the menu says so). A wipe or a copy that couldn't be finished is finished at the desktop app's
  next start, and only then: an ordinary start does nothing here
  ([`desktop/main.mjs`](../desktop/main.mjs), tested by
  [`e2e-desktop/desktop.spec.ts`](../e2e-desktop/desktop.spec.ts)). Still not reached: what the
  desktop window stored in earlier launches, the log, anything that already left the computer, and
  the disk under the data file.
- **Bank and card accounts:** *Take back* beside an account in Settings stops it being used, but
  its row (the name and days) stays in the data file. Delete, with *Your bank and card accounts*
  ticked, erases every account, taken back or not. Figures read from an account's statements are
  not removed with it (nothing links a figure to its account yet), and "Always allow every
  account" goes with *Your settings*.
- **The receipts' key file (`receipts.key`) is never removed by DotAmi ([8i]),** not by Delete and
  not by uninstalling (the data folder stays). Deleting it, or `Local State`, by hand loses every
  receipt encrypted with it, except those in a backup; Delete's *Your receipts* removes the receipts
  themselves.

### What the policy will need to say

- Receipts DotAmi set aside (after *Start a new key*, or before a restore) stay on the computer, in the
  backups folder, until the person deletes them, with DotAmi's Delete menu or by hand; once deleted they
  can never be opened, even if the old key comes back. A key file set aside on its own stays until the
  person deletes it by hand.
- **Encryption at rest ([8i])** protects against an administrator account while the person is signed
  out, a copied or synced data folder, and a disk read outside Windows; not against anything running
  as the person, and only as strong as the Windows password. Losing the key loses the data except what
  a backup holds. Backups hold the data decrypted (so they restore elsewhere); an older version can't
  open an encrypted file.

- A HEIC photo added as a receipt is kept as given. Showing it hands the picture data to the person's
  own graphics driver or operating system to decode, on their computer; nothing is sent elsewhere, and
  DotAmi keeps no decoded copy. Keeping graphics drivers and the operating system up to date is part of
  keeping that safe, and is the person's (or their computer maker's) to do.

- A receipt is a copy of the person's own file, kept as given: it can hold their name, address,
  the last digits of a card or another person's details, which DotAmi never asks for and cannot
  remove. It stays on the computer, encrypted by the desktop app (not by a copy run from source); a
  backup carries it, locked with the passphrase every backup now takes.
- The desktop app's log can hold the location of the data folder and, after a failed database
  update, the database's description of what failed; it holds nothing the person typed.
- People who build DotAmi from its source code: the project's own commands switch off the usage
  reports of the tools it is built with; installing and the development server still contact
  npm's registry, and commands typed by hand report unless the person sets the two variables.
- A calendar file the person saves and imports leaves DotAmi's hands: once in a calendar that
  syncs online, its general reminder text and dates are held by that calendar's company, and
  deleting it is done in that calendar, not in DotAmi.
- A tax return the person drops is read on their computer, in memory, and not kept or sent; only
  four T2125 lines and their pages are shown. The PDF reader is Mozilla's pdf.js, run so it
  can't connect anywhere.
- Deleting an idea in DotAmi does not delete the business expense records attached to it: they
  stay on the person's computer, in DotAmi's data file, as "not attached yet", until the person
  deletes the expense records themselves. DotAmi says so before the idea is deleted.
- Delete removes DotAmi's own copy only: backups the person made and anything already shared
  still hold what was deleted, and so do the safety copies in the backups folder unless the person
  ticks them, and the CRA generally
  expects business records to be kept six years, which Delete doesn't change.
- A GnuCash book the person drops is read on their computer, in memory, in a worker that can't
  connect anywhere, and is not kept or sent; only the monthly totals of the accounts they tick,
  and agree to, are stored, as figures from "Books / file".
- The names people give their bank and card accounts are kept in the data file, with the day
  they agreed to the warning and the day they took the account back; "ending" and four digits is
  the most of a number a name may hold. DotAmi never keeps the account or card number itself.
- In the desktop app, receipt files are encrypted on the computer with a key only the person's
  Windows account can open. Other standard accounts are already kept out of the data folder by
  Windows' folder permissions; what encryption adds is protection from an administrator account,
  copies of the folder and a disk read outside Windows, not from programs the person runs (or an
  administrator runs as them). The data file is encrypted the same way, with a key of its own,
  when the person agrees (they are asked first, and Settings can turn it off). Losing the key (a
  Windows profile reset) loses the receipts except those in a backup. A copy run from source doesn't encrypt them.

### Still open (carried forward until decided)

Decisions the policy depends on. Each is in Part 4 of
[settings-and-edge-cases.md](architecture/settings-and-edge-cases.md#part-4--not-decided-yet-the-maintainers-calls)
unless marked otherwise.

- **Usage sharing.** Decided 2026-10-05: people are asked, and nothing is shared unless they say
  yes. **Not built; nothing is collected.** Still open: what would be sent, where it goes, who sees
  the results (Part 4 §1). Crash reports on their own are open too (§2).
- **A privacy policy and terms of use**, for the app and the landing page, reviewed by a privacy
  professional (including which privacy laws apply) **before anything is collected** and before the
  first download is promoted (§4, §1).
- **Minimum age** — who DotAmi is for, given it handles money and tax (§7).
- **Support channel** — where people ask for help: GitHub Discussions, email, or nothing yet (§8).
- **Uninstalling** — today it leaves the data folder (see 0.2.0); whether to offer deleting it (§6).
- **Accessibility target** — a published standard to test against (§9).
- **Exporting all your data** in an open format, beyond backups (§5).
- **Receipt files** for expense records — decided 2026-10-07 to keep copies in the data folder,
  carried by backups; built in this version (the [8i] entries above)
  ([figures-privacy-review.md](architecture/figures-privacy-review.md#receipts-still-proposed)).
- **Encrypting the database file** — the maintainer said yes on 2026-10-09, and on 2026-10-10 chose
  how: the package above (installed, and measured first); when the key is lost, backups only plus a
  **Start fresh** button that keeps the locked file (moved aside, never deleted), asked twice; **a
  passphrase required on every backup** from then on (older backups still restore); and a person free
  to say no: the window before an existing data file is first encrypted offers **Back up first…**,
  **Encrypt now**, **Not now** (asked again later) and **Never** (a plain warning, and a switch in
  Settings to turn it on later). **Built** in this version (the [8i] entries
  above say what is kept and asked). DotAmi keeps one new file, `database.key` (a random key wrapped by
  Windows' per-user protection); a lost key loses everything not in a backup, and an older DotAmi
  can't open the file (going back needs a backup). Decided 2026-10-10 (the maintainer's decision 5): a
  brand-new data folder is asked too, and the Settings switch can turn locking off, decrypting the data
  file at the next start (above). Still open, for the maintainer: whether receipt encryption should be
  able to be turned off too (it isn't; the receipts keep their own key)
  ([database-encryption.md](architecture/database-encryption.md), "The maintainer's decisions";
  [the privacy review](architecture/figures-privacy-review.md#privacy-review-encrypting-the-database-file-design-2026-10-09-being-built)).
- **Deleting things.** The Delete menu is built ([8d], above), and can clear the safety copies in
  the backups folder. Still open: clearing what the desktop window stored in earlier launches, and
  whether an agent may ever delete ([delete-menu.md](ui-spec/your-data/delete-menu.md#cleanup--open-questions)).
- Found while writing this log, not yet raised as decisions: the desktop app's log
  (`logs/server.log`) is appended to and never trimmed, and nothing removes old safety copies in
  `backups/` by itself, only the person through Delete ([`desktop/main.mjs`](../desktop/main.mjs),
  [`desktop/migrate.mjs`](../desktop/migrate.mjs));
  and nobody has yet checked what the browser engine inside the desktop app (Electron's Chromium)
  writes to the data folder or requests on its own.

---

## [0.2.1] — 2026-10-08

Your figures, reminders, and the store for expense records ([CHANGELOG](../CHANGELOG.md)).

### What DotAmi keeps, and where

All in the one data file (see 0.2.0 for where it is). Three new tables, listed in
[`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts) and on *What DotAmi knows about you*:

- **Your figures** (`Figure`) — totals about the business that the person typed, read from a file,
  or an agent proposed: the amount, the period, the currency, where it came from (for a file, **its
  file name** and how many rows were added up; [`prisma/schema.prisma`](../prisma/schema.prisma)),
  and the days it was proposed, agreed to and taken back. Turned-down and taken-back figures stay in
  the file with their amounts. Never the file itself.
- **Your settings** (`Setting`) — the first saved choice, *Figure reminders*: which of monthly,
  quarterly and yearly the person ticked, which ideas have their reminder switch on, and which
  reminder banners were answered *Not this time* (as an idea number DotAmi made up and the last day
  of the period). Never an amount or the person's words.
- **Your expense records** (`Expense`) — single business expenses, the one place DotAmi keeps
  single transactions: the day, amount and currency, who it was paid to and what for (the person's
  words), an optional category, seller's address and GST/HST number, where it came from, and its
  state with dates. **No bank or card number** (there is no column for one) and **no receipt file**.
  No screen uses it yet. Review: [figures-privacy-review.md](architecture/figures-privacy-review.md#privacy-review-expense-records-and-receipts-8i),
  design: [expense-records.md](architecture/expense-records.md).
- **Files dropped on "Add from a file"** (Excel, CSV) are read inside the app's window, in memory:
  the bytes never reach DotAmi's server or the disk; only the monthly totals go on to be proposed
  ([figures-privacy-review.md](architecture/figures-privacy-review.md)). A bank or card file is
  turned away unopened.
- **The log is cleaner.** Routes that failed used to write whole error objects, which can quote a
  statement's words or an idea's name, and the database library's own error report could print the
  values it was given; both now write only an error's name and code
  ([`lib/api/log-error.ts`](../lib/api/log-error.ts), [`lib/prisma.ts`](../lib/prisma.ts),
  [`tests/error-logging.spec.ts`](../tests/error-logging.spec.ts)). Lines written by 0.2.0 stay in
  the log (it is never trimmed).
- Browser storage: unchanged (see 0.1.0).

### What leaves the computer, and to whom

- **No new request out.** The same three as 0.2.0: the update check (desktop app), the intake
  sentence (a copy run from source with a model key), and files the person saves.
- **A network check now guards this.** `tests/privacy-inventory.spec.ts` reads the source and fails
  on a request, a network package, a table or a browser-storage key that isn't listed in the
  inventory. It is a safety net, not a proof: what it can't see is listed in the inventory's header.

### Packages that ship

New, each read before it was added ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts),
`DEPENDENCIES`):

- `fflate` — unzips spreadsheets; no network code found.
- `read-excel-file` — reads .xlsx; no network code found.
- `papaparse` — reads CSV; **can** fetch an address when asked (`download: true`), which DotAmi
  never asks; its one use is listed for review.
- `ofx-js` 1.1.2 — reads bank OFX/QFX files; pinned exactly and read in full
  ([ofx-reader-review.md](connectors/ofx-reader-review.md)); no screen uses it yet.
- Unchanged: `next`, `react`, `react-dom`, `@prisma/client`, `@anthropic-ai/sdk` (can reach
  Anthropic; used only with a key), and `electron-updater` in the desktop app (reaches GitHub).

### New powers or permissions

- **Agents and other programs can propose, never confirm.** The figures and expense routes accept a
  proposal from any program on the computer that calls DotAmi's local address; agreeing, taking back
  and turning down answer only to DotAmi's own window (`Sec-Fetch-Site: same-origin`; tested in
  [`tests/expenses-store.spec.ts`](../tests/expenses-store.spec.ts) and the figures tests).
- The settings route (`/api/settings`) answers only DotAmi's own window.

### What the person must agree to

- **Every figure is agreed to** in the agree prompt before it counts: grouped by source, amounts
  editable, *Agree* or *No, I'll do it myself*, with *"Double-check what DotAmi did, and how, before
  you agree."* above the buttons. Closing it agrees to nothing.
- **"Add from a file" asks where the file is from**, every time.
- Expense records wait for the same click (no screen for it yet).

### How to remove it

- *Retract* (an agreed figure) or *Discard* (a waiting one) stops it counting; **the row, amount
  included, stays in the data file**. Nothing erases a figure.
- A setting is changed by changing the choice; the row stays. Nothing deletes a setting.
- Nothing in the app removes an expense record.
- *What DotAmi knows about you* lists everything, and says it can't remove anything yet.
- Deleting the data file removes all of it; the safety copies in `backups/` hold everything the
  file held when they were made, retracted figures included.

### What the policy will need to say

- DotAmi keeps business totals and single business expense records the person agreed to keep, in a
  file on their own computer, and never a bank or card number.
- An expense record says who was paid and for what, which can reveal more than a total (a clinic, a
  lawyer); the words are the person's own.
- The name of a file a figure came from is kept with the figure.
- Files dropped into DotAmi are read in the window and not kept.
- Taking back or turning down a figure does not erase it; deletion doesn't exist yet. The policy
  must not promise deletion until it does.
- A program on the person's computer can propose figures and expense records; only the person's
  click in DotAmi's window makes them count.

---

## [0.2.0] — 2026-10-06

The first desktop release: an installer, the update button, backup and restore, and the move from
PostgreSQL to SQLite ([CHANGELOG](../CHANGELOG.md), [desktop-app.md](architecture/desktop-app.md)).

### What DotAmi keeps, and where

- **One SQLite file instead of a PostgreSQL server** (2026-09-28): `prisma/dotami.db` by default
  from source; `dotami.db` in the app's own folder (`%APPDATA%\DotAmi` on Windows) in the desktop
  app. The same five tables as 0.1.0.
- **Beside it, in the desktop app** ([desktop-app.md](architecture/desktop-app.md)):
  - `backups/` — whole copies of the data file, made before each database update and before each
    restore. Nothing removes them.
  - `logs/server.log` — what the app did (starting, updates, backups and restores with the file's
    location). Appended to, never trimmed. **In this version a failing route could write a whole
    error object**, which can quote a statement's words or an idea's name, and the database library's
    error report could print the values it was given; fixed in 0.2.1.
  - The window's browser storage (the three keys below) lives in this folder too
    ([`lib/privacy/inventory.ts`](../lib/privacy/inventory.ts)). What else Electron's browser engine
    writes there (caches) is *not checked*.
- **Backup files** (`.dotami-backup`) wherever the person saves them: the whole database, locked
  with a passphrase (AES-256-GCM) only if the person chooses one. Default: no passphrase.
- **The settings page** reads facts about this copy (where the data file is, whether a model key
  is set; never the key itself) and stores nothing ([`lib/settings/today.ts`](../lib/settings/today.ts)).

### What leaves the computer, and to whom

- **The update check** (desktop app): each time it starts, and on *Help → Check for updates*, it
  asks GitHub Releases for a newer version and downloads it. GitHub sees the computer's internet
  address and which version it runs; none of the person's data. Off for a copy run from source.
- **The intake sentence**: the desktop app never sends it (it removes `ANTHROPIC_API_KEY` from its
  server's environment, [`desktop/main.mjs`](../desktop/main.mjs)). A copy run from source with a
  key sends the sentence to Anthropic, as in 0.1.0.
- **Fonts no longer come from Google** (2026-09-21): they ship with the app. Since then a page
  contacts only DotAmi's own server; a Content-Security-Policy on every page enforces it
  ([`middleware.ts`](../middleware.ts)).
- **Outside links** open in the person's own browser, only when clicked.
- **Developer tools**: Prisma's check-in is off for the `prisma:*` scripts and in CI; the desktop app
  doesn't ship the Prisma CLI. Next.js's telemetry is off in the desktop app, its build and CI, but
  **still on for `npm run dev` and `npm run build` from source** in this version; README and the
  settings page said how to turn it off (switched off by default after 0.2.1, see [Unreleased]).
- **Closed in this version:**
  - Every request whose Host isn't this computer's own name is refused (the DNS-rebinding guard,
    [`lib/http/allowed-host.ts`](../lib/http/allowed-host.ts)). Before it, a web page the person
    visited could read and write DotAmi's data through a rebinding trick (found in testing on
    2026-10-06; [figures-privacy-review.md](architecture/figures-privacy-review.md)).
  - The development server listens on `127.0.0.1` only (2026-09-20); before, anything on the same
    network could reach it.
  - Every write route now has a body-size cap and a rate limit (commit `4d1c18f`); in 0.1.0 only
    the two routes that could call Anthropic (`/api/intent/parse`, `/api/playbook`) had them.
  - Write routes accept only same-origin `application/json` bodies (commit `79a0082`, new in 0.2.0).

### Packages that ship

- `next` 15.5, `react` and `react-dom` 19, `@prisma/client`, `@anthropic-ai/sdk` (reaches Anthropic,
  only with a key).
- **Desktop app**: Electron (its browser engine and Node) and `electron-updater` (reaches GitHub
  Releases). Whether Electron's browser engine makes requests of its own is *not checked*.
- `recharts` removed (nothing used it).

### New powers or permissions

- **The desktop app** writes its data folder, runs its own server on a free port on `127.0.0.1`,
  downloads updates, opens backup and restore dialogs, and opens `https` links in the person's
  browser. The window may write to the clipboard (*Copy path*) and nothing else
  ([`desktop/main.mjs`](../desktop/main.mjs)). Installs per user, no administrator rights.
- **It is not code-signed**: Windows shows "Windows protected your PC" on first install.

### What the person must agree to

- Getting past Windows' warning on first install (*More info → Run anyway*). The installer is one
  click and shows no terms ([`desktop/package.mjs`](../desktop/package.mjs), `oneClick`).
- **Installing an update**: downloaded on its own, installed only after *Restart and update*.
- **A backup passphrase** is optional, after the warning *"lose it and the backup can't be opened —
  nobody can recover it"*.
- **A restore** is confirmed after the backup is checked; a copy of what it replaces is kept.

### How to remove it

- **Uninstalling leaves the data folder** (`deleteAppDataOnUninstall: false`); *File → Open data
  folder* shows it, and deleting it removes everything, backups and log included.
- Nothing in the app deletes an idea or a statement; a link between ideas has a *remove* button.
- Backup files the person saved are theirs: DotAmi doesn't know where they are.

### What the policy will need to say

- Where the data lives (one file in the app's folder), that DotAmi has no server, and that
  uninstalling leaves the data until the person deletes the folder.
- The update check: what GitHub sees, when it happens, and that updates install only on a click.
- Backups hold everything, are unlocked unless the person chooses a passphrase, and a lost
  passphrase can't be recovered.
- The log and the safety copies: what they hold, and that nothing trims them.
- The app is unsigned, and why the person sees Windows' warning.

---

## [0.1.0] — 2026-09-20 (snapshot)

The first public snapshot: a web app run from source, on a PostgreSQL database
(`git show v0.1.0`).

### What DotAmi keeps, and where

- **A PostgreSQL database** the person runs themselves (`prisma/schema.prisma` at `v0.1.0`):
  - `User` — one placeholder account, no sign-in.
  - `PersonStatement` — what the person said about themselves, word for word, dated; never edited
    or summarised.
  - `Venture` — each idea: name, type, province, first- and third-year revenue estimates, structure,
    whether hiring first, tags, a planned capital purchase, employment status, stage, notes.
  - `VentureLink` — links between ideas, with the person's reason.
  - `ScenarioState` — map progress: steps marked active, done or set aside, and branches taken.
- **Browser storage** (the same three keys to this day):
  - `localStorage` `dotami-employment-suggestions` — job descriptions typed under "Other…" on the
    intake, offered back next time; no end date.
  - `sessionStorage` `dotami-journey-v3` — the intake in progress, including the sentence typed and
    the revenue estimates; gone when the tab closes.
  - `sessionStorage` `dotami-person-unsaved` — a statement that couldn't be saved; gone when the tab
    closes.
- **A playbook** the person downloads is a file they save.

### What leaves the computer, and to whom

- **Every page view asked Google for fonts**: `app/globals.css` imported Inter and JetBrains Mono
  from `fonts.googleapis.com`, so Google's servers saw the computer's internet address and browser
  on each visit, although the README said nothing was sent. Fixed the next day (2026-09-21, in 0.2.0).
- **The intake sentence** went to Anthropic when the person set `ANTHROPIC_API_KEY`; otherwise a
  keyword matcher read it on the computer.
- **The optional statute store** ran `python` on its own `lookup.py` when `LAW_STORE_PATH` was set;
  what that program does is outside this repository.
- **Developer tools reported by default**: Next.js telemetry on `next dev`, `next build` and
  `next lint`; Prisma's check-in on every Prisma command.
- **Reachable from the network**: `next dev` listened on every network interface (fixed
  2026-09-20, after the snapshot), and nothing checked the Host a request was addressed to (fixed in
  0.2.0). There was no sign-in. The two routes that could call Anthropic (`/api/intent/parse`,
  `/api/playbook`) had a body-size cap and a rate limit; the other write routes had neither
  (`lib/api/body-limit.ts`, `lib/api/rate-limit.ts` at `v0.1.0`).

### Packages that ship

- `next` 14.2, `react` and `react-dom` 18, `@prisma/client`, `@anthropic-ai/sdk` 0.92 (reaches
  Anthropic, only with a key), `recharts` (listed, not used by any page). No check of each package's
  network use existed yet.

### New powers or permissions

- A server on the person's computer with no sign-in, and the statute store's `python` program.

### What the person must agree to

- Nothing was asked: no prompt, no terms.

### How to remove it

- Nothing in the app deleted an idea or a statement; a link between ideas had a *remove* button.
  Dropping the database removed everything. Browser storage: clearing the site's data.

### What the policy will need to say

- If the policy covers earlier versions: 0.1.0 contacted Google for fonts on every page, and its
  development server could be reached from the local network.
