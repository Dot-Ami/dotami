# Changelog

Every catalog entry carries its own dates: `lastVerified`, the day its source was last read (and,
since 2026-10-11, `readBy` when who read it is on record), or since 2026-10-11 a tool check, the day
a script found the quoted words on the page.
This file is the other half: what changed in the project between snapshots. A version here is
a dated snapshot, not a promise of stability.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Security
- **DotAmi's server now answers only DotAmi's own window, not another Windows account on the same
  computer** (found 2026-10-23 by a research critic and checked against the code). Where the gap was: in the
  desktop app, on the person's computer, only while DotAmi was open. The server listens on `127.0.0.1`,
  and every Windows account on a computer shares that address, so a program running under another
  standard account on a shared PC (a family member's, a guest's) could call `http://127.0.0.1:<port>/api/...`
  and read the person's ideas, figures and expense records, and, by writing `Sec-Fetch-Site: same-origin`
  itself, confirm figures and change settings, with no login. Windows' folder permissions and the encrypted
  data file kept that account out of the files themselves. Nothing was sent anywhere, and there is no sign
  it was ever used. Now each launch makes a fresh random 32-byte secret; DotAmi's window sends it with every
  request, added by the desktop app below the page so no page script sees it, and every page, server action
  and API route refuses a request without it (403). It is never written to a file or the log. Nothing
  changes on the screen. **What it doesn't stop:** a program running as the person's own Windows account,
  which can read DotAmi's memory and files; the privacy review says so. A copy run from source has no window
  to send the secret, so it stays open to every program on the computer and says so in the terminal each
  time it starts (`lib/http/launch-secret.ts`, `middleware.ts`, `desktop/main.mjs`, `scripts/next.mjs`;
  [figures-privacy-review.md](docs/architecture/figures-privacy-review.md), [desktop-app.md](docs/architecture/desktop-app.md), part 5, The server).
  Tests: `e2e/launch-secret.spec.ts` (on the old code the plain call got 200 and the ideas, and the forged
  agree confirmed the figure), `tests/launch-secret.spec.ts`, and a desktop test in `e2e-desktop/desktop.spec.ts`.
- **The desktop app moves to Electron 44.9.1** (from 44.8.0; Dependabot alert 61, rated high, and
  Dependabot's #219, whose lockfile this replaces). Some of eMudhra's intermediate certificates were
  compromised; 44.9.1 refuses certificates issued through them, in Chromium's networking and in Node's
  `tls`, `https` and `fetch`
  ([GHSA-jr5w-w6x2-84p9](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9),
  CVE-2026-115570, read 2026-10-30). **Where the gap was, for DotAmi: the update check.** It runs in the
  desktop app's main process through electron-updater, which uses Electron's own network module, that is
  Chromium's networking (`loadUpdater` in `desktop/main.mjs`;
  `node_modules/electron-updater/out/electronHttpExecutor.js`, 6.8.9). On 44.8.0, someone holding a
  certificate issued through those intermediates and able to intercept the person's network could pose as
  GitHub to it and offer a fake update. The download's SHA-512 check wouldn't catch that, because the hash
  comes from the same place, and no code signature is checked (code signing is deferred,
  [desktop-app.md](docs/architecture/desktop-app.md), What protects an update); installing would still take
  the person's click on "Restart and update". The desktop app's server never calls the model: the app takes
  `ANTHROPIC_API_KEY` out of its environment (`serverEnv` in `desktop/main.mjs`). A copy run from source runs
  on plain Node, which this doesn't change. **Copies already installed (0.4.1 and earlier, on Electron 44.8.0
  or older) get the fix with the next release**, which they download through the old check. The other
  changes since 44.8.0, by Electron's
  [44.9.0](https://github.com/electron/electron/releases/tag/v44.9.0) and
  [44.9.1](https://github.com/electron/electron/releases/tag/v44.9.1) notes (read 2026-10-30), don't reach
  DotAmi: the macOS app shims are for Macs; the fix for windows opened from links is for windows DotAmi
  never opens (`setWindowOpenHandler` in `desktop/main.mjs` denies every one and hands the link to the
  person's own browser); and DotAmi doesn't use `setCertificateVerifyProc`. For developers: Dependabot's
  rewrite of `package-lock.json` dropped `"gypfile": false` from the database package's entry, so
  `tests/database-package.spec.ts` failed on #219; `node scripts/keep-gypfile.mjs` put it back.
- **The desktop app moves to Electron 44.10.1 and electron-updater 6.8.11, the Anthropic library to
  0.137.0, and the installer is built with electron-builder 26.18.0** (from 44.9.1, 6.8.9, 0.135.0 and
  26.15.3; Dependabot's #212, whose lockfile this replaces, went only as far as Electron 44.9.3). Along the
  way npm moves two development packages to their patched versions: undici 6.29.0, which `node-gyp` uses
  (Dependabot alerts 62, 72, 74 and 76, three rated high; #228 makes the same change), and fast-uri 3.1.8,
  which electron-builder uses, through ajv, to check its settings (alerts 63 to 66, rated medium and low).
  **Electron:** 44.10.1 brings Node.js 24.22.1 (from 24.22.0), a Node security release that fixes 8 CVEs on
  Node 24: 4 rated high, 3 medium and 1 low, by Node's
  [security notice](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases) (read
  2026-10-31; the [24.22.1 notes](https://nodejs.org/en/blog/release/v24.22.1), read 2026-10-31, list the same
  8). In plain words: three are in how Node checks that a secure connection reached the computer it asked
  for, in TLS (how a program makes a secure connection): CVE-2026-106069 and CVE-2026-105483 (high) and
  CVE-2026-106072 (medium); one let a DNS lookup (the lookup that turns a web address into a computer's
  address) look up a different name from the one it was given: CVE-2026-105482 (high); one is in unpacking
  Brotli, one kind of compressed data: CVE-2026-111497 (high); one let a reused connection take a reply written before its
  request: CVE-2026-105481 (medium); one made programs started from the same saved copy of Node repeat the
  same random values: CVE-2026-106074 (medium); and one is in Node's optional switch that limits which files
  a program may use: CVE-2026-106073 (low). Node's notes also list newer security certificates and
  libraries, with no CVE. Electron's [44.10.0](https://github.com/electron/electron/releases/tag/v44.10.0)
  moves Chromium, its browser engine, to 152.0.7977.169 (from .167), and
  [44.10.1](https://github.com/electron/electron/releases/tag/v44.10.1) adds 18 fixes Electron copied from
  Chromium and its graphics and JavaScript parts (Dawn, Skia and V8; electron/electron#55492), with no CVE
  named (read 2026-10-31); 44.9.3 added fixes copied from Chromium and its parts (ANGLE, PDFium, Skia and
  V8), and the [44.9.2](https://github.com/electron/electron/releases/tag/v44.9.2) notes list nothing
  ([44.9.3](https://github.com/electron/electron/releases/tag/v44.9.3), read 2026-10-30). Electron marks none
  of its own fixes in 44.10.0 as security fixes. **Where it reaches DotAmi:** the Chromium fixes reach the
  window (DotAmi's pages, and the receipt files a person adds) and the update check, which goes through
  Electron's own network module, that is Chromium's networking (`loadUpdater` in `desktop/main.mjs`;
  electron-updater's `electronHttpExecutor.js`). Two of 44.10.0's fixes reach how the installed app reads its
  own files, which are packed into one archive, `resources/app.asar` (its code, the window's preload and the
  migrations; electron-builder's default; the server runs from its own folder beside it,
  `desktop/package.mjs`): a damaged archive whose size fields don't match the file's length is now handled
  (electron/electron#55176), and the main process and the programs it starts now read paths inside the
  archive the same way (#55183). The time-zone data moves to tzdata 2026e: Electron's note names
  Europe/London, and the [tz database's own notes](https://github.com/eggert/tz/blob/main/NEWS) (Release
  2026e, read 2026-10-31) add that Manitoba no longer turns its clocks back on 2026-11-01, so for a person
  there the day DotAmi counts as today follows that change (`localDay` in `lib/figures/age.ts`). **What
  doesn't reach DotAmi:** in the desktop app, Node runs the main process and the server, and neither sends
  anything through Node's TLS or DNS. The main process's one request is a `HEAD` to DotAmi's own server on
  127.0.0.1 (`waitForServer` in `desktop/main.mjs`); the server's one outside request, the Anthropic call in
  `app/api/intent/parse/route.ts`, runs only with `ANTHROPIC_API_KEY`, which the app takes out of the
  server's environment (`serverEnv` in `desktop/main.mjs`). DotAmi's own code doesn't look names up with
  Node's `dns` or turn on Node's file-permission switch, and never unpacks Brotli (the gzip and zip files a
  person adds are unpacked by a JavaScript library, `fflate`, not by Node). The File System Access fix (#55330) is for pickers DotAmi's
  pages never open (the window is refused every permission but writing to the clipboard,
  `setPermissionRequestHandler` in `desktop/main.mjs`); DotAmi doesn't use `protocol.registerSource`
  (#55177), `onSendHeaders` (#55168; it uses `onBeforeSendHeaders`), `session.registerPreloadScript`,
  extensions, `webContents.adjustSelection` or `net.fetch`, and its menu has no DevTools item;
  `utilityProcess` now reports an exit when the app quits while one is still starting (#55273), which
  DotAmi's server handler ignores while quitting; the rest are for Linux, macOS and login items. Copies
  already installed get Electron 44.10.1 with the next release; a copy run from source runs on plain Node,
  which this doesn't change. **The update
  checker:** an update that downloads only the changed parts of the new installer (from the release's
  `.blockmap`) now works in cases where 6.8.9 gave up and downloaded the whole file; a stale saved block
  map is removed so it can't spoil the next one; and a saved update whose file name is missing or is a
  folder path is refused
  ([6.8.10](https://github.com/electron-userland/electron-builder/releases/tag/electron-updater%406.8.10),
  [6.8.11](https://github.com/electron-userland/electron-builder/releases/tag/electron-updater%406.8.11),
  read 2026-10-30). Its requests still go only to DotAmi's GitHub releases, with the same headers: the new
  release, and, when no block map is saved, the old version's `.blockmap` from the release before. 6.8.9
  fetched that too; now that a stale one is deleted, the fetch can happen where 6.8.9 read its saved copy.
  One new progress line, kept in the log as written, names that `.blockmap`'s address on GitHub. **The
  Anthropic library**
  ([0.136.0](https://github.com/anthropics/anthropic-sdk-typescript/releases/tag/sdk-v0.136.0),
  [0.137.0](https://github.com/anthropics/anthropic-sdk-typescript/releases/tag/sdk-v0.137.0), read
  2026-10-30) adds administration and user-profile endpoints DotAmi doesn't call, changes how streamed
  answers are read (DotAmi's one call, `messages.create` in `app/api/intent/parse/route.ts`, doesn't stream)
  and hides one more header from its own logs; a request is built the same way. The desktop app never calls
  the model. **The installer:** since
  [26.16.0](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.16.0), its
  step that closes a DotAmi still running starts PowerShell with `-NoProfile -NonInteractive`, so the
  person's own PowerShell profile doesn't run, and
  [26.15.6](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.15.6)
  makes sure it installs the main program and its native files (the notes from
  [26.15.4](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.15.4) to
  [26.18.0](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.18.0),
  read 2026-10-30). The other changes are for macOS, Linux, other
  kinds of installer, options DotAmi doesn't set (`differentialPackage: "store-asar"`, `useZip`), or the
  build itself (signing log lines, path checks, the native-rebuild tool, which DotAmi switches off); the
  installer's own templates differ from 26.15.3's only by those PowerShell flags. The Windows update steps
  in [desktop-app.md](docs/architecture/desktop-app.md) were re-read in the new versions: the same, except
  one moved line number. The code comments that cite electron-updater 6.8.9 by line now say the lines are
  the same in 6.8.11 (`desktop/log.mjs`, `lib/privacy/inventory.ts`, `tests/error-logging.spec.ts`). For developers: Dependabot's rewrite of
  `package-lock.json` dropped `"gypfile": false` from the database package's entry, so
  `tests/database-package.spec.ts` failed on #212; `node scripts/keep-gypfile.mjs` put it back. npm's rewrite
  for Electron 44.10.1 dropped it again, and the script put it back again.
  `@noble/hashes` goes back from 2.4.0 to 1.8.0 because app-builder-lib
  [26.16.0](https://github.com/electron-userland/electron-builder/releases/tag/electron-builder%4026.16.0)
  asks for version 1 (`^1.8.0` in its package.json on npm, where 26.15.3 asked for `^2.2.0`; read
  2026-10-31); it makes the
  `.blockmap` when the installer is built, and doesn't ship.
- **undici, a library for web requests that only developer tools use, moves to its patched versions**
  (6.29.0 to 6.29.1 and 7.30.0 to 7.30.1; Dependabot's #225, whose lockfile this replaces). It closes
  Dependabot alerts 62, 72, 74 and 76 (the 6.29.0 copy; #229 makes the same change) and 70, 73, 75, 77 and
  78 (the 7.30.0 copy); seven are rated high, two medium. The [6.29.1](https://github.com/nodejs/undici/releases/tag/v6.29.1) and
  [7.30.1](https://github.com/nodejs/undici/releases/tag/v7.30.1) notes (read 2026-10-30) fix ways a
  malicious server could crash the program using undici or make it run out of memory, a way custom
  certificate checks were silently dropped, and, in 7.30.1, a way a cached answer could be stored under the
  wrong address. **Neither copy ships in DotAmi:** 7.30.1 is an optional part of `@electron/get`, which
  downloads Electron when the packages install and loads undici only to go through a proxy
  (`dist/proxy.js`), and 6.29.1 is used by `node-gyp`, which electron-builder's native rebuild step brings;
  all are development packages. Nothing in DotAmi imports undici (the privacy scan in
  `tests/helpers/source-scan.ts` would flag it), so nothing about what DotAmi keeps, sends, ships or asks
  changes. For developers: Dependabot's rewrite of `package-lock.json` dropped `"gypfile": false` from the
  database package's entry, so `tests/database-package.spec.ts` failed on #225; `node scripts/keep-gypfile.mjs`
  put it back.

### Added
- **A weekly check now says when a law in the law store moved on its site, and keeps one issue about it**
  (2026-12-08, builder tools and the `Law store` workflow only; nothing changes on any screen). A new committed lock,
  `tools/law-store/sources.lock.json`, holds what the last accepted build read: each law's page date, and its file's
  address, ETag, Last-Modified (kept as a fingerprint, since the header carries a time of day), length and sha256.
  Only `build.py --write-lock` writes it, from the bytes that build read (not with `--saved` or `--skip`; a file read
  from the GitHub copy fails the build). `freshness.py` compares the sites with it, validators first and the file's
  hash only when they differ or are missing (Alberta's page sends none, so it is hashed; it is otherwise read only to
  its date block), and says SAME, PAGE-DATE-ONLY (the page's date moved, the file did not: said, not red), MOVED
  (with both page dates), UNREACHABLE, NOT-IN-LOCK or LOCK-MISSING, exit 1 on the last four. `issue.py` keeps one
  issue labelled `law-store` through `gh`: opened when something is red, commented on only when the recorded state
  changed, closed when all is well; `--dry-run` makes no call. The workflow gains a weekly schedule and a manual run:
  the `weekly` job (alone with `issues: write`, in its own concurrency group) builds, runs every check, then the
  freshness check and the issue step, and goes red on any failure; a manual `refresh-lock` run builds, writes a new
  lock and opens a pull request for the maintainer to merge. GitHub turns a schedule off after 60 days without
  activity; the workflow says so. The first lock was made from the sites as read on 2026-12-08 (federal pages
  current to 2026-11-12, Alberta's page current as of 2026-09-02), and a check against it right after said SAME for
  all four ([tools/law-store/README.md](tools/law-store/README.md), [law-store.md](docs/architecture/law-store.md)).
  A file cut off before the length its site declared is UNREACHABLE (and never written into a lock), not MOVED;
  `issue.py` takes the freshness result's own red, a broken lock, no law checked or an unknown state as red, and never
  closes the issue on them; a lock that is not UTF-8, is nested too deeply or holds an entry that is not an object is
  LOCK-MISSING, not a crash. Selftest 270 → 305 checks; all new ones fail on the code before this change, and the
  three workflow checks each catch a planted fault (the weekly job on a pull request, a pull-request build reading
  Alberta, a push to main from refresh-lock).
- **The law store now holds Alberta's Business Corporations Act, section by section, and every answer with words
  carries the notice picked for its source** (2026-12-07, builder tools only; nothing changes on any screen).
  `build.py` reads the King's Printer's page once, takes its "Current as of" date from the same bytes, and cuts the
  Act into sections by the page's own Word classes (`tools/law-store/contract/kings_printer.py`): 293 sections on the
  page of 2026-09-02, no table of contents, no footer, ranges kept as printed (`52 to 80`), and a section flagged
  repealed only when all of it is. Alberta has no pieces and no per-section dates (the README says so). The parse
  refuses the page by name when its numbers do not rise, when a section its own table of contents lists is not found,
  when a class is new, when the page is not whole (cut short, even between two paragraphs), when a paragraph has no
  closing tag, or when its bytes are not UTF-8. When the site refuses (403, 429, a page cut short, a page with no
  Act text) the build names it, says a person can open the page in DotAmi's own browser, never retries, still
  builds and reports the federal laws, and exits 1; `--skip abca` builds without reading that site, and the
  pull-request checks do so. The look-up's answers carry `notice` (the federal fullest notice with the Open
  Government Licence – Canada, or Alberta's "© Alberta King's Printer, [year]." line, word for word) and
  `noticeComplete` (false while Alberta's year is a blank); an Alberta answer has `fileDate: null`. Requests no
  longer carry a contact address in their User-Agent. A federal file cut short now falls back to its GitHub copy
  instead of stopping the build
  ([tools/law-store/README.md](tools/law-store/README.md), [law-store.md](docs/architecture/law-store.md)).
  Selftest 230 → 270 checks; 38 of the 40 new ones fail on the code before this change (one of the two others
  guards selftest's own output, and fails on the selftest without its fix).
- **Every piece of an Act is now a row of its own in the law store** (2026-11-23, builder tools only; nothing changes
  in a released build, where the route answers 503 without a store; on a computer where a store was built with these
  tools, Show the words shows one reason line where it showed another paragraph's words, see the entry under
  Changed). Until now the store held a section as one block of words, and a place inside it, such as a
  paragraph, could only be found by walking the marks in that block. Now `tools/law-store/contract/pieces.py` cuts each
  section along the units the official XML file itself marks (subsections, paragraphs, subparagraphs, clauses,
  definitions, the lines of a formula, the words that carry on after a list), and a new `piece` table
  (`migrations/0008_pieces.sql`) holds each one: its own words, its label, its own heading and its place in the tree.
  A place is named by a path such as `(12)(a)(ii)`; a repeat of a path in one section gets `{dup#2}`. From the official
  files read on 2026-11-21 (the Income Tax Act and the Income Tax Regulations, current to 2026-10-29) and 2026-11-23
  (the Canada Business Corporations Act, current to 2026-03-31) the store holds 41,126, 13,241 and 2,455 pieces, and
  the Act has 3 repeated paths. Two checks run on every law. The pieces' own words, put back in order, equal the
  section's words (762 of 762 sections of the Act, 564 of 564 of the Regulations, 297 of 297 of the corporations Act).
  And the 40,298, 12,953 and 2,455 pieces that carry the file's own id have the same words, label and heading as the
  element with that id (none differ). The new `piece_check.py` runs both on the three laws, and the `Law store`
  workflow now also reads the Regulations and runs it. **What it does not do:** pieces for the insides of schedules
  other than the Regulations' Schedule II classes (19 schedule rows of the Regulations and 9 of the corporations Act
  have none), French, Alberta, where each definition applies, or cross-references per piece. **What did not change:**
  the stored text of every Act, every section row, migrations 0001 to 0007, `parse_provisions.py`,
  `extract_references.py`, and every TypeScript file. A store built before this must be built again with these tools
  ([tools/law-store/README.md](tools/law-store/README.md), [law-store.md](docs/architecture/law-store.md)).
  Since 2026-12-06 a section whose pieces do not add up gets none; bad dates and too-deep or damaged files are refused.
- **Idea files: the layout, and the code that writes and reads one, with no screen yet** (story S2.5.51, pull request 2,
  tasks 51a and 51c; the maintainer's picks of 2026-11-29). One idea saved as a `.dotami-idea` file of its own, built from
  the backup file's parts with its own first line (`DOTAMI-IDEA`), a header that holds none of the person's words, a
  fingerprint on every part and the backup's passphrase lock (required on every file, and covering the header), written
  beside its name and renamed so a crash never leaves half a file. It holds the idea's own answers only: the idea, its
  map's progress, its steps' progress, its figures, the businesses watched (unless unticked) and the sentence typed for
  it; never a key, another idea or a link to one, a setting, a statement about the person, an expense record or a receipt
  (it counts those it left out). The reader refuses, with nothing touched, a changed byte, a wrong or missing passphrase,
  a file with no lock, a newer layout, and anything in it the layout doesn't name. One idea goes out and comes back the
  same: `placeIdea` writes it back in one transaction, as a second idea or as the same idea. A real layout-1 file is kept as
  a test, and a test fails the day a table gains a column the layout hasn't decided. **Nothing calls any of it yet**: Save,
  Open, the "already here" question and the ideas folder are the next pull requests. Design and the privacy review to read:
  [idea-files.md](docs/architecture/idea-files.md); code: `desktop/idea-file.mjs`, `lib/idea-file/rows.ts`; tests:
  `tests/idea-file.spec.ts`.
- **One idea can be deleted by itself** (story S2.5.51, pull request 1; the maintainer's ruling of 2026-11-11 that a
  person can delete anything they want, from anywhere). `DELETE /api/ventures/<id>` (page only, rate limited, the
  body read through the shared guard) deletes one idea with its links, map progress, step progress, figures and
  watched businesses in one transaction, takes its number out of the reminder setting, and wipes the file's free
  space as Delete does, so its words are not left in the file. Its expense records stay as "not attached yet" and
  the sentence typed for it stays among the person's statements, as when every idea is deleted. The privacy list no
  longer says "Nothing deletes a single idea yet". The button, **Delete this idea…**, sits at the foot of each idea's
  card on *Your futures* (the maintainer's pick of 2026-12-06): a first question says what goes and what stays, with
  counts read from the data file, a second asks for good, and the card says what was done until it is closed. Also
  deleting the typed sentence or the expense records with the idea waits for the maintainer's letters; today's rules
  stand. Tests: `tests/privacy-delete.spec.ts`, `e2e/delete-idea.spec.ts`, `e2e/no-verdict.spec.ts`.
- **The law store's builder tools are in this repository** (the maintainer's ruling of 2026-11-03 that DotAmi
  relies on no other project). `tools/law-store/` holds the Python that builds and checks the statute store behind
  "Show the words": the contract and its refusals, the parsers, the schema and the source registry, plus
  `new_store.py`, which makes an empty store. It never runs on a person's computer and nothing in it ships. No built
  store and no Act text is committed: whether law text may ship in a public release waits on a lawyer's answer. The
  `Law store` workflow runs `selftest.py`, then `cite_check.py` against the Income Tax Act and the Canada Business
  Corporations Act fetched into a throw-away store on the runner. `cite_check.py` now fails when a claim isn't
  found: until now only a fake that came back real did, so a planted fake claim, or a store with nothing in it,
  still exited 0. The app reaches the store through `LAW_STORE_PATH` as before and no screen changes
  ([tools/law-store/README.md](tools/law-store/README.md), [law-store.md](docs/architecture/law-store.md)).
- **A catalog of the phases a business can go through** (task 48c, story S2.5.48; `lib/engines/phases/v2026/`,
  [docs/engines/phases.md](docs/engines/phases.md)): where a business stands (4), its legal form (3), and the 33
  changes the official pages name, in six groups. Written from the list the maintainer read against the CRA's
  "Maintain your business" page on 2026-11-12, and held to it by `tests/phase-catalog.spec.ts`. Every source is a
  tool check (92 quotes on 41 pages, found by `scripts/check-quotes.mjs` on 2026-11-12), and the three CRA pages the
  maintainer read in full on 2026-10-25 record that read too; every "leads to" cites the
  page that says so; a source whose words sit in a fold that is shut when the page opens names the fold (9 quotes).
  One link from the list, retiring leading to selling, was held back at first, since no CRA page says it; since
  2026-11-13 it cites Alberta's career site ALIS ("owners looking to retire" may offer good terms "to the right
  buyer"), on the maintainer's word, and every source's site is checked against one list shared with the test
  list. No screen reads the catalog yet; `lib/engines/all-citations.ts` lists its sources for the quote check.
- **Pick a future tells a person who wrote about closing, pausing or selling a business, or being behind on
  filings, that no road is written for that yet, quoting their own words** (the maintainer's pick of 2026-11-11,
  made on pictures of four placements drawn on the real screen). On the typed way's last screen, when the sentence
  the person typed holds such words, one line shows in front of the futures: *You wrote “closing”. None is written
  yet for closing, pausing or selling a business, or for catching up on filings. Not here yet? keeps your note.*
  **Before:** that sentence showed only after a Skip at the job question. Of the test set's 39 ideas about a
  business closing, pausing, being sold or behind, the 25 whose person picks a job were told only *No road is
  written for <job> yet*, and went on to a road about starting. **Now:** 34 of the 39 are told. The five that
  aren't are listed as known gaps: four are about moving, a bankruptcy, a receiver and starting a paused business
  up again, which the sentence doesn't name, and one says an unlicensed daycare, which DotAmi must not quote back
  as being behind. **What it never does:** it quotes, it doesn't
  conclude; nothing is kept or sent; no card moves, none is hidden, no road is picked. A word counts only with
  the words around it that make it about a business or its filings (*closing my retail store*, not *close to the
  GST line*; *behind on GST*, not *behind on orders*), in English only, and a sentence the list misses sees the
  screen as before. **A rule changed:** this screen's design said DotAmi doesn't read the person's words to guess
  the kind of idea; it now reads them for this one line (`docs/ui-spec/futures/03-road-match.md`, case D).
  `lib/front-door/situation-words.ts`, `components/front-door/job-and-road-steps.tsx`, `lib/front-door/words.ts`
  (`pickWords.youWrote`). Tests: `tests/situation-words.spec.ts`; two new promises in the idea harness,
  `ends:situation-said` and `nothing-derived:situation`, each proven by a planted mistake
  (`tests/idea-harness-plants.spec.ts`, which also holds the 21 as they were before); `e2e/three-steps.spec.ts`
  in a real browser.
- **Tests: the phases a business can go through, as three lists** (2026-11-11, tests only; the maintainer's picks of
  2026-11-11 on business phases, b1 A). `tests/fixtures/phases/v1.ts` keeps apart what the official pages keep apart:
  where a business stands (not started, running, paused, ended), its legal form (the CRA's three business structures,
  two of them in DotAmi's rules today, and six other kinds of organization the registries name, kept for later), and
  33 changes it can go through in six groups (keeping the record straight, owners or legal form, growing, stopping,
  coming back, catching up), each with the official pages behind it, which legal forms they speak of, and what it
  leads to. The maintainer's 12 situation values are mapped onto the three. Every page was fetched on 2026-11-11 and
  found to say what its entry leans on: a tool's check, not a person's read. No road is written for any of the 33,
  nothing in the app reads the file, and nothing a person sees changes. `tests/phase-lists.spec.ts` fails on a page
  that isn't an official https page, a "leads to" naming nothing, an id used twice, or a group that shrinks.
- **Build provenance for the Windows installer** (the house-cleaning audit of 2026-10-31). None of the installer
  releases so far (0.2.0 to 0.4.1) carried a signature or anything saying where it was built. The release workflow
  now has GitHub's `actions/attest-build-provenance` sign a statement that this repository's `release.yml`, at the
  tagged commit, built the installer with its SHA-256, and adds that statement to the draft release as
  `DotAmi-Setup-<version>.exe.sigstore.json`. Anyone can check a download with
  `gh attestation verify DotAmi-Setup-x.y.z.exe --repo Dot-Ami/dotami`. The installer is still unsigned, so
  Windows SmartScreen still warns, and provenance proves which workflow and commit built the file, not who
  published it ([desktop-app.md](docs/architecture/desktop-app.md), its last section). It first runs on the next
  tagged release. `.github/workflows/release.yml`.
- **A test that each hand-written `.d.mts` file names exactly what its JavaScript module exports**
  (`tests/declarations-match.spec.ts`). The tests that import a module from `desktop/` or `scripts/` are
  typed against the `.d.mts` file (a file of type declarations) written by hand beside it, never against
  the module itself, and nothing compared the two. The test reads both files as code, not as text, and
  fails, naming the file and the name,
  when a declaration file declares a value its module doesn't export, or the module exports one the
  declaration file doesn't declare (type-only exports aside). All 26 pairs (18 in `desktop/`, 8 in
  `scripts/`) match today.
- **The quote checker reads a table row as one piece, and the Productivity Grant's card names who pays which share**
  (the maintainer's answers of 2026-10-29: "Teach the checker to read a table row as one piece" and "One new check
  that holds the old and new sentences"). `scripts/check-quotes.mjs` also reads each table row as one piece, its
  cells joined by " | ", so a quote can hold a row's label with the line beside it ("Employer | Must contribute 25%
  …"), never two rows; every cell is still found alone, and a run over every recorded quote found the same ones on
  the old and the new code. The card's line now reads Employer: “Must contribute 25% …”; Government of Alberta:
  “Contributes the other 75% …”, the labels being the page's own table cells. The entry also quotes the page's
  requirements for registered employers and some of what training and costs count (no screen draws those yet), and
  its authority is "Alberta / federal", on the page's sentence on who delivers and funds it. The page's three time
  items stay in the source's tool check only. One run found all 27 quotes on 2026-10-29, so the source's one tool check is
  of that day; the maintainer's read of 2026-10-25 still wins on screen. Whether a sole proprietor counts is still
  open (the page never says). It can't help a table a page's script draws, such as the CRA's GST/HST rates
  (`tests/check-quotes.spec.ts`, `tests/productivity-grant.spec.ts`; docs/engines/citations.md § The checker).
- **The Canada-Alberta Productivity Grant, for ideas in Alberta** (the maintainer's call a-call-1 on his reading
  list of 2026-10-23: "ADD it"). The program whose page the Canada-Alberta Job Grant's old address now opens is in
  the programs catalog under its own id, `grant-capg`; the Job Grant's id is never reused. Its card says only what
  Alberta's page says, in quote marks: “Must contribute 25% of the total eligible training costs …”, “Contributes
  the other 75% of the cost to a maximum of $5,000 per employed trainee per fiscal year” and “An employer is
  eligible for up to a maximum amount of $100,000 per fiscal year” (who contributes which share isn't in the words
  DotAmi holds, so no line names it; until 2026-10-29, see the entry above). Outside the quotes it says only "If training employees is on the venture's
  path" and the page's name. The page's “be operational in Alberta for at least one year” is a time, so it is not
  on the card's line. The reading list's matcher found the four quotes on the page on 2026-10-23, kept as a tool
  check (a networked `node scripts/check-quotes.mjs` run should find them again), and the maintainer read the page
  in full on 2026-10-25, so the card's source says "Read by a person on 2026-10-25"; a read wins on screen, so the
  words the tool found, the one-year rule among them, are not listed under it (see *Changed*). It shows for every idea in Alberta, at every structure and kind of work (the page's words DotAmi
  holds name neither), as a grant to check first, never as needing incorporation, and its reason says only "Shown
  because you selected Alberta." (a provincial program that lists no kind of work no longer says "your venture
  activity match this program", `lib/brain/evaluate.ts` `evaluateGrant`). Road 0's *Hire first employee* names it,
  so for an idea that hires first the map draws it under that card; road 0's other panels list it under
  *Elsewhere on your map*. It is not on the apprentice road, which draws no rules and tax cards, and not outside
  Alberta. What the page asks of employers beyond that (until 2026-10-29; see the entry above), whether a sole
  proprietor counts, and who else funds it (until 2026-10-29; see the entry above) aren't in the words DotAmi holds,
  so the card says none of them ([docs/engines/grants.md](docs/engines/grants.md)).
  Tests: `tests/productivity-grant.spec.ts` (on the old code there was no such entry), `tests/road-map.spec.ts`
  (the one card the map gained), `tests/cockpit-screen.spec.ts`; road 0's 11 panels in
  `tests/fixtures/official-fees/panels-before.json` are redrawn for it, and for five map stages' corrections
  (*Fixed*), and no other panel changes.
- **About this job** ([14i], task 25h; [docs/ui-spec/cockpit/about-this-job.md](docs/ui-spec/cockpit/about-this-job.md)).
  Once you've picked the job closest to your work, the goal bar's *Look closer* menu has *About this job*, which
  opens in the right-hand panel (on a phone, a sheet over the road). Four rows, always in this order: the
  government's *Employment requirements* for the job's group, quoted word for word under a line saying they are
  its words (Statistics Canada's NOC 2021); the wages Job Bank publishes for the group, the row labelled with the
  level its own source code gives, its period and survey, and "Not what a shop earns, and not what you would
  earn" (a region with no figures says so, with the government's note and the row it points to); a plain line
  that business counts aren't in this version; and *Where to look yourself*: Job Bank's wage search, BizPaL and
  (in Alberta) Tradesecrets, each the site's own general page, with the job's name and code shown as text to
  copy, never in a link. Outside Alberta the wage row is the one for the province or territory as a whole, with
  why under the row's label. It only shows: nothing on the road changes, and nothing new is kept. The government's files are read on
  DotAmi's own server, so the large job and wage lists never load into the page. Until your region is kept
  (Pick a future's next step, its own change) the wage row is the province's own, saying your region isn't
  picked. The screen checks read it: no verdict, no time in DotAmi's own words (the government's quoted lines
  pass only on this row, only as the shipped file holds them), and its own clutter limit. The browser idea
  sweep opens it too, for every swept idea that names a job, and reads every wage figure back as the wage
  file's own row (a summed wage, or a figure outside its row, is caught).
- **One list of outside sources and their terms** (the research kit's source registry,
  `lib/engines/research-kit/v2026/registry.ts`; [docs/architecture/research-kit.md](docs/architecture/research-kit.md)
  § 5.2). Plumbing, with no change on screen: one card for each government file the kit ships in this phase and
  the next (the job and skills files, the job titles, the wage file, the industry code list, the business counts
  and census tables marked as later), the two ad libraries, and the sites whose terms bar scripts (Job Bank's
  pages, YellowPages.ca, Canada411, Google Maps, DOZR, Kijiji, Meta), plus Google's Ads Transparency Center,
  never fetched because its terms couldn't be read (the maintainer's call, 2026-10-21; still a link you open
  yourself). The other sources the design names (the
  live look-ups on a person's own account, the place lists, Apollo and ZoomInfo, and the rent-price places) get
  their cards in phase 3. Each says how DotAmi may reach it,
  what may be kept, its licence and credit line, and the words on its own terms page that decided it, with the
  day (most were found word for word by the quote checker on 2026-10-20). A test refuses a card with a field
  missing, an unknown licence, a vendor's estimate feeding a total, or a site whose terms bar scripts marked as
  something DotAmi fetches. It makes possible: every new data source checked the same way before it ships, and
  one never-fetch list the Lens will obey. The ad-library links in *Others in this line of work* now come from it.
- **One way to import government data** (`scripts/lib/import-kit.mjs`, § 5.4): each file read in its own text
  encoding, its pinned checksum checked, its licence line taken from the registry, and a plain "A newer … may be
  out." once a source's stated next release has come. The OaSIS skills import now runs on it and makes the same
  module, byte for byte. It makes possible: the job titles, wages and industry list of the next tasks, each as
  one small file.
- **`npm run data:check`**, a step of `npm run ci:quality` and of CI on every pull request: every importer's
  government files checked against their pins and its generated module rebuilt and compared, offline. A changed
  byte in a government file, or a hand edit to a generated module, now fails the pull request.
- **Job Bank's published wages, imported, not shown yet** ([14i], task 25i; the maintainer's word of
  2026-10-21). Plumbing, with no change on screen: Job Bank's 2025 wage file from open.canada.ca (revised
  2025-11-19, Open Government Licence – Canada), pinned by its checksum and committed as downloaded under
  `data/job-bank-wages-2025/`, becomes `lib/engines/wages/v2026/`. For each job group and place it keeps the
  low, median and high wage exactly as the file prints them, whether they are hourly or yearly, the reference
  period, the row's own source code and the level that code says (a row filed under Calgary whose code says
  "province" is an Alberta-wide figure), and the file's note where it published no figures. A look-up gives
  the file's own row for a job in an economic region or in a province as a whole, and says plainly when the
  file has no such row, never borrowing a neighbour's. Wages only: no outlook ratings, and never a person's
  income or part of any total. The licence's credit line is on `/licences`. It makes possible: the wage row of
  *About this job* (25h).
- **Tests: the gate knows a published wage and a quoted government requirement** (29i, 29k; for *About this
  job*, before it is built). No change on screen. A wage the government publishes for a job group is now a kind
  of number the "every number cited or the person's own" check accepts, but only on *About this job*'s wage row,
  only beside the row it comes from, and only when that row carries its source code, the geography level the
  code gives, and its reference period (`tests/helpers/number-provenance.ts`); a wage is never one of the lines
  a total adds up, so a wage put into a cost, a total or a gauge fails. The government's "Employment
  requirements" lines (*"a one- or two-year hairstyling apprenticeship"*) pass the no-times check by one rule
  for their kind of source instead of one entry per line: only inside quote marks, under the label that says
  they are the government's words, on *About this job*'s requirements row, and only lines the run read
  word for word from the shipped file for the group the label names (`tests/helpers/official-quotes.ts`;
  until the importer ships those lines, none pass anywhere). The same words without the label or the quote
  marks, on any other screen, or a sentence of DotAmi's own put in quote marks under the label, still fail.
  The verdict check gets the same treatment for the one requirement line the design allows (group 53200's
  *"strongly recommended"*), under its label only. The browser sweep now takes out only a catalog citation's
  own quote before its no-times check, where it used to take out anything in quote marks. Over all 2,122
  requirement lines of the elements file (the copy of 2026-10-15), 404 hold a time and 1 a verdict phrase as
  DotAmi's words; drawn on the requirements row with the group's lines read, none is caught, and planted on a
  plan step, or with nothing read, all 404 are.
- **The government's job titles, imported** (task 28a). Two files, each pinned by its SHA-256 and checked by
  `npm run data:check`: OaSIS 2025's "Example Titles" (18,666 titles for the 900 jobs, Employment and Social
  Development Canada, Open Government Licence – Canada; `lib/engines/oasis/v2026/titles.ts`) and Statistics
  Canada's NOC 2021 Version 1.0 elements file (each of the 516 job groups' example titles and its "Employment
  requirements", word for word, as the government's own lines; `lib/engines/noc/v2021/`), under the Statistics
  Canada Open Licence with its notice ("Adapted from Statistics Canada, …"), the maintainer's call 4 of
  2026-10-21. Both are listed on `/licences`. Plumbing, with no change on screen yet: they feed *What's closest
  to your work?* and *About this job*.
- **The search behind *What's closest to your work?*** (the engine half of task 28b;
  `lib/engines/oasis/v2026/title-search.ts`), with no screen yet. The person's words are looked for in the
  government's example titles and the job names (research 28f's rule H: a word matches a title word with the
  same first five letters, so "plumbing" finds Plumbers); jobs are grouped by how many of the words their titles
  hold, in the government's code order inside each group, never ranked; each result names the title it
  matched. DotAmi's own short word list (`lib/engines/oasis/v2026/dotami-word-list.ts`: filler words and
  business words left out and named, and a few everyday words such as "salon" or "dayhome" pointed at one of a
  job's own government titles) is the maintainer's to approve line by line, and anything it finds sits in its
  own last group, said to be DotAmi's. On the 220 test ideas with an expected job, the expected job is in the
  group shown first for 153 (today's search finds 20), and 4 get no result at all (today 187).
- **Roads name the jobs they're written for, and Alberta's wage regions are data** (task 25e's phase 2 part,
  [docs/architecture/research-kit.md](docs/architecture/research-kit.md) § 5.3). Plumbing, with no change on
  screen yet. *From apprentice to your own shop* says it is written for 72311 Cabinetmakers, and *Starting any
  business in Alberta* says it is written for no particular job; the road checks refuse a job code the
  government's list doesn't have. One function gives the roads written for the job a person picked, in the
  order they were written, and none when none is, without falling back to the general road (for Pick a future's
  road match, next). The job is still only the person's own pick: nothing picks it from a road. A job-links
  file holds an entry only for a job a road is written for (today Cabinetmakers), with its industry and place
  lists left empty until the lists they come from are in DotAmi; every other job gets a line saying so.
  Alberta's eight economic regions, with Statistics Canada's codes and names as published, are now data for
  the "Which region are you in?" question, with their source and credit line in the source registry and on
  /licences; reading the person's answer never works a region out from their area. The industry code list
  (NAICS) moved to phase 3 with the industry question, as the maintainer decided. Nothing DotAmi keeps, sends or
  asks changes.
- **Outside Alberta, the federal steps that apply everywhere, and your province named** ([14l], tasks 28d and
  29j; [docs/ui-spec/futures/04-outside-alberta.md](docs/ui-spec/futures/04-outside-alberta.md)). A new road,
  *The federal steps for any business in Canada* (`road-federal-steps-ca`), is *Starting any business in
  Alberta* without Alberta: the same map stages and federal *before you open* steps, built from road 0's own
  parts so the two can't drift apart, less *Register your business name* (all alberta.ca) and the two lines and
  the links that rest on an Alberta page (WCB Alberta on *Hire first employee*, registering a name on *Service
  vs. productize*); 13 steps. Step 3 of *Pick a future*'s three steps (and the end of the typed way) lists it
  only for a person in Canada outside Alberta, first, under *Written for all of Canada*, saying "The federal
  steps only. Ontario's own steps aren't written yet"; the two Alberta futures sit behind one button, *Show the
  2 futures written for Alberta*, and still say "Written for Alberta. You said Ontario." when shown. Outside
  Alberta every job is matched only against the futures written for the person's place, so for a picked job
  the step says "No road is written for Cabinetmakers (72311.00) in Ontario yet." and that the federal steps
  below are written for all of Canada, not for that job, while each folded Alberta card says what it's written
  for; with the job skipped it says the futures are grouped. Typed-in ideas outside Alberta now end on these
  same steps, so none ends on a road not written for its place (190 ideas before). On that road the cockpit's goal bar and *Your plan* say "Future: The
  federal steps for any business in Canada · Ontario's own steps aren't written yet", and each step shows its
  federal sources and the person's own province's, with a line such as "1 source for other provinces isn't
  shown." where it left one out; *Export* lists the same sources with the same line. The rules and tax cards
  are unchanged (they still pick Ontario's and British Columbia's own entries), and so is the list of provinces whose rules the catalogs carry (the maintainer's
  call). *Your destination* now counts the federal road for a place outside Alberta as written for all of Canada,
  apart from the place's own, so it agrees with the card ("1 future listed is written for all of Canada; none is
  written for Yukon yet."). The idea harness and the browser sweep run it for the corpus's 156 business ideas
  outside Alberta, now marked as ideas the federal road is written for; the known gap "the road drawn isn't
  written for the idea's place" on Pick a future went from 190 ideas to 22, mostly because the test's invented
  person now clicks the federal card for those ideas. The 22 left are 13 whose note under *Not here yet?* still
  opens the Alberta road and 9 whose person opens the folded Alberta futures and picks one (both questions for
  the maintainer); the browser sweep now has a ninth fixed idea that picks a folded Alberta future every week.
  The two new screens have clutter budgets of their own, by a written rule: a screen added after
  the 2026-10-17 baseline starts no looser than the screen it stands beside. Nothing DotAmi keeps changes: a
  picked future keeps the road's id, as before.
- **Pick a future asks three things before any road is drawn: what's closest to your work, where you are, and
  which future** ([14l] tasks 28b and 29h, [14g] task 23g; docs/ui-spec/futures/01, 02 and 03). *What's
  closest to your work?* searches the government's example job titles for your own words and lists the jobs that
  hold them, grouped by how many of your words each job's titles hold, in the government's code order inside
  each group, with jobs found only through DotAmi's own word list in a last group of their own; nothing is
  picked until you click a job, and *Skip this question* is always there. In Alberta, *Where you are* then asks
  which area you're in (Calgary, Edmonton, Lethbridge, Red Deer, somewhere else in Alberta, or I don't know), and
  then which of Alberta's eight economic regions, listed as Statistics Canada publishes them: the region is never
  worked out from the area. Outside Alberta that step asks nothing and says why. The futures then list the road
  written for your pick of job first, under its own heading; for a job no road is written for, the step says
  so (*No road is written for Barbers (63210.02) yet.*), holds the place *About this job* fills in its own pull
  request, and lists the general road, saying it isn't written for that job; nothing is saved until you open a
  future. The typed way, *I already have an idea*, now ends on the same three steps on the intake page in place
  of **Open my map** (the maintainer's call 1 of 2026-10-21), so a typed idea is saved on the road the person
  opened. The cockpit's **Pick a job** runs the same search. The words you type are searched on DotAmi's own
  server on your computer and never kept; the job, the area and the region are kept with the idea, each with
  its day, only when you open a future (four new optional columns on the idea, through a migration that adds
  them and changes nothing else), shown on *Your plan*, and deleted with the idea; *What DotAmi knows about you*
  names the area and the region on lines of their own under *Your ideas*. While a search waits, the line under
  the box says *Looking in the government's example titles…*. When every word typed is on
  DotAmi's filler or business-word list (*my own shop*), the step says nothing was searched, under the *Not
  searched* line, and never that no government title holds those words. In Alberta, *About this job* reads the
  answers kept here: it shows the published wage row for the region you picked (Alberta's own row for *I don't
  know* or no answer) and shows your area back; outside Alberta it shows the province's or territory's row as
  before. *Where you are* doesn't yet say you can change your region from *About this job*: that button comes
  later. The idea harness and the browser idea sweep
  find each person's job through the search from their own words (the kind of work, or the job's own name), never
  by its code, and accept the honest "not written yet" ending; the sweep plays the three steps.
- **Quality numbers on every CI run, and a Quality line for the release notes** ([14n], task 32a; the plan's
  S2.5.32, "best results without analytics"). For the people building DotAmi, with no change in the app:
  `npm run quality:report` prints, and writes to `test-results/quality.md`, what the tests already compute,
  counted on 2026-10-22: where each of the 367 invented test ideas ends when typed in (323 on the general road,
  *Starting any business in Alberta*, which any idea can reach; 44 stop before any road is shown; 0 of the 11
  ideas with a road of their own written for them reach it), the ideas shown a road that isn't theirs with
  nothing on screen saying so (37 today; phase 2 aims for 0), how often "What's closest to your work?" lists
  the job an idea expects (in the group it opens for 150 of 220, anywhere in its lists for 172, no job at all
  for 4; the cockpit's older job list, 20), how busy each screen looks at each width from the last browser run,
  source health (each citation by who checked it, sources whose stated next release date has passed, the 5
  citations on government pages that answered "page not found", and, only when a builder asks with `--live`,
  a live run of the quote checker), and how the ideas pass the idea test (140 break none of its rules; the
  other 227 only rules listed as known and not yet fixed). The clutter is counted with the clutter test's own
  rule and the job search with the count its floor test holds, so the report can't print a number the tests
  don't. CI prints it after the tests and after the browser run, and on the run's summary page; no number fails
  anything yet. `npm run quality:line` gives the one Quality line, in plain words, each release adds here;
  a part the run didn't count (the job search, the clutter, the sources, or the live quote check) says so in
  the line. Made on a builder's Windows machine, its clutter part counts with the Windows allowance, so it
  can differ from CI's. Nothing comes from the people using DotAmi, and nothing is sent anywhere.
- **Silent fallbacks now fail the tests** (the maintainer's call 32, 2026-10-22). The idea harness fails when any
  test idea lands on a future not written for it with nothing on screen saying so, even if someone lists it as a
  known gap; today's count is 0, and a planted fault (the save dropping the road the person opened) makes it fail.
  Tests only: nothing a person sees changes.
- **The same idea in every province and territory, and the test ideas reworded** (tasks 37a and 37b, tests only).
  Four test ideas run in all 13 places, each way in: no other province's step, source, cost line, way to
  incorporate or wage row may show, every source, fee and way to incorporate written for the person's own
  province must show, and the federal steps stay the same everywhere. Every test idea is also
  reworded (capitals, lower case, a typo, another word order, emoji, no accents, its city swapped for its
  province, and 14 in French): the province the words name, the job found by the person's own words and the
  roads offered must stay the same, and Lloydminster, on the Alberta–Saskatchewan border, never names one
  province. Each check fails on a planted fault. Three things they found today are listed rather than skipped;
  none has a story yet, and each waits on the maintainer's call: in Alberta, *Hire first employee* on the general road lists Ontario's and
  British Columbia's employment-standards pages as its sources; a misspelt word in the kind of work finds the job
  only by its own name (84 of the 220 test ideas with a job); and "à Regina" in French names no province (fixed
  2026-10-23, below).
- **A repeated-losses caution is back on the Hobby vs. business card, in the CRA audit manual's own words**
  (2026-10-27; the maintainer's "yah, lets use it"; his answers of 2026-10-29). Under a new id,
  `risk-losses-source-of-income` (the retired `risk-hobby-reclassification` stays retired), its box quotes four
  sentences of the CRA's *Income Tax Audit Manual*, chapter 27, joined only by "The CRA's Income Tax Audit Manual,
  chapter 27:" and "The same page:". The fourth, after the sentence on a personal element, is the page's passage from
  *Martin v The Queen*: “It is only where the personal element so overshadows any element of commerciality as to
  substantially displace it that one may conclude that the activity is merely a hobby and is not a business at all.”
  `node scripts/check-quotes.mjs` found all four on the live page in one run on 2026-10-29, and nobody has read the
  page in full yet, so its check is a tool's only, of that day. A risk box draws no sources of its own, so the same
  citation is listed under the card too: the card's sources are the CRA's *Setting up your business* ("Read by a
  person on 2026-10-25") and chapter 27 ("Checked by a tool on 2026-10-29"). The box keeps the card: the maintainer's
  call of 2026-10-25 that retired it has his answer of 2026-10-29 recorded beside it
  ([docs/architecture/cards-in-official-words.md](docs/architecture/cards-in-official-words.md), § The maintainer's
  calls). The card's own description and Lens lines are unchanged, still his open question
  ([docs/engines/citations.md](docs/engines/citations.md), § Outside the list, item 3). Test:
  `tests/repeated-losses-read.spec.ts`.
- **Tests: 18 more invented ideas, for six changes a business reports that no test idea named** (2026-11-10, tests
  only; the maintainer's pick of 2026-11-09). The CRA's page
  [Maintain your business](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/business-registration/maintain-business.html)
  lists the changes a business reports. Six of them had no test idea: bankruptcy or receivership, an amalgamation, a
  change of fiscal year-end, resuming after a pause, the death of an owner or partner, and buying an existing business.
  `tests/fixtures/ideas/v1.ts` now has three invented ideas for each (ideas 368 to 385, 385 in all), in all 13
  provinces and territories between them, two in French and two with an emoji. Nothing a person sees changes. All 18
  hold every promise of the idea harness. Five of them join a gap already listed, not a new one: with a word of the
  kind of work misspelt, the job is found only by its own name (now 89 of the 233 test ideas with a job,
  `tests/fixtures/ideas/accuracy-gaps.ts`). The job-search counts `tests/job-title-search.spec.ts` holds rise with the
  larger set (233 ideas with a job, 161 found in the group shown open). What the 18 show: no road is written for any of
  the six, so each idea expects none (the author's expectation, for the maintainer to check), and typed in, each is
  drawn on the road for starting a business in its place (16 on the federal steps, 2 on Alberta's general road).
### Fixed
- **The law store's builder no longer flags a section as repealed because one part of it carries a "Repealed" mark, and
  no longer takes a section quoted inside another for a section of the Act** (2026-11-23, builder tools only; nothing
  on any screen changes). What was wrong: `_is_repealed` in `tools/law-store/contract/ingest_xml.py` flagged a whole
  section when it had no `Subsection` and any `Repealed` mark anywhere inside it, so a section made of paragraphs or
  definitions with one marked paragraph was flagged, and the quote gate refuses a quote from a flagged section. On the
  official Income Tax Act file read 2026-11-21, 7 of the 57 flagged sections were not notices (54, 60, 122.6, 127.55,
  190.11, 190.13 and 204); in the Income Tax Regulations, 10 of 77 (body sections 1406, 2101, 2104, 4601, 6701, 8000
  and 8600, and Schedule II classes 10, 43.1 and 43.2). Separately, `parse_act` walked every `Section` element, so a
  section quoted inside an amending provision became a row of its own: one in the Act (a label made of a quote mark
  and 85) and one in the Regulations (a second 2606, which the duplicate-label rule then dropped, printing "1 dup
  labels dropped"). Now a section is flagged only when its only children are a label, a marginal note, a text and a
  historical note, and every word of its text sits inside a `Repealed` mark (spaces and line breaks ignored); and a
  `Section` inside another `Section` gets no row. Counts on the same files: flagged 57 to 50 in the Act, 77 to 67 in
  the Regulations, 5 to 3 in the Canada Business Corporations Act (sections 147 and 258.1 are no longer flagged); the Act's
  rows 763 to 762; the Regulations' duplicate message gone. What did not change: the stored text, its length and its
  sha256 in all three laws, and the `char_start`, `char_end` and order number of every row that is still there. The
  quoted words stay in the text where they were. A store built before this change gets the corrected flags when its
  Act is ingested again, but keeps the quote-mark row until the store is rebuilt. "Repealed" here is what the file
  marks, not a reading of the law. Tests: 18 more checks in `tools/law-store/contract/selftest.py` (57 in all), on
  invented XML.
- **A write-off that needs care now starts amber, "check first", not green** (2026-11-05). Home office, vehicle and
  capital equipment read "applies as answered" for anyone whose kind of work matched, even a person who had said
  nothing about a home, a car or personal use. [`docs/engines/writeoffs.md`](docs/engines/writeoffs.md) has always made
  these yellow, but the code lowered a card only on a `professional-required` risk read, so their `caution` left them
  green. A maintainer's check found the two disagreeing, and the maintainer's ruling of 2026-11-05 was "Yellow, as the
  doc says". `attachRisk` in `lib/brain/evaluate.ts` now lowers a write-off on a `caution` too. Write-offs only: the
  business-or-hobby card also carries a `caution`, the doc doesn't speak to it, and it stays as it was. Meals and
  software tools have no risk read and stay green. No card's words, sources or risk read changed, and no card appears
  or disappears; only the colour and its label do. Capital equipment's caution still appears only when a capital
  purchase is on the person's path.
- **The desktop app's start-up questions close as soon as they're answered** (2026-10-31). The window that asks
  whether to lock the data file, and the one shown when the data file's key can't be opened, used to stay on the
  screen after a click, not redrawing, until DotAmi had made the key and prepared the data file; on a slow
  computer that could look as if the app had stopped. The answer is now acted on once its window is gone
  (`desktop/main.mjs` `askInWindow`). After the answer, no DotAmi window is on the screen until the main window
  shows ("Preparing DotAmi…" is closed for good when the question opens); whether to show something there is a
  separate change for the maintainer. This is the likeliest cause of one of the desktop tests' two failures on CI,
  and the only one that reproduces it: the click on **Encrypt now** gave up while its window stayed open (runs
  39968358405, 39974613525, 40149944677, 41054321382). Keeping the app's main process (the part that opens its
  windows) busy after the answer reproduces that failure word for word on the code before this change, and the
  same test passes with this change. The backup passphrase window (`askPassphrase`) has the same shape and is
  unchanged, and so are the tests' plain clicks on buttons that close a start-up window (the lost-key window's
  **Quit**, **Restore from a backup…** and **Start fresh**, the lock question's **Back up first…** and **Keep it
  unencrypted**): a possible follow-up. Developers: `describeVenture` in `e2e-desktop/desktop.spec.ts` now waits for
  the map as long as Playwright waits for the clicks before it, instead of the shorter default for an `expect`,
  which ran out on CI with the map not yet there (the retry passed in 19 of the 20; whether the map would have come
  later isn't known, and the new log line will say), and writes a line to the test log when the map needed more
  than that old default.
- **The tests read the same line endings on Windows as on CI.** `.gitattributes` gains
  `* text=auto eol=lf`, so every text file is checked out with Unix line endings, even where git's
  `core.autocrlf` is on (Git for Windows' default). Until now a Windows clone had Windows line endings
  on disk while the repository stores Unix ones, and `tests/prerelease-honesty.spec.ts` failed there
  (its planted control looked for a `"\n"` in `docs/privacy-log.md` that wasn't on disk); CI runs the
  unit tests on Ubuntu only, so it never saw that. That spec now reads the log with its line endings
  made Unix ones, as other specs already do. The `.gitattributes` line takes effect on a new clone; an
  existing Windows clone, with its work committed first (the command throws away uncommitted changes),
  runs `git rm -r --cached . && git reset --hard` once (CONTRIBUTING.md, *Line endings on Windows*). The
  repository's stored files don't change.
- **Mara's example: its prices re-opened, and no promotion length in DotAmi's own words** (2026-10-27). The
  sellers' pages a review couldn't re-open were opened again: every Busy Bee Tools, Autodesk and QuickBooks
  price is the same as on 2026-10-14 (Autodesk's appear once a browser draws the page); Lee Valley's showed a
  bot check that was not bypassed, so its clamp price rests on the checks of 2026-10-14. Busy Bee's planer
  is in stock now, at the same clearance price; its note says both days. Eight software notes said how long a
  promotion runs ("a promotion showed $3/mo for 6 months"); they now say the promotional price only, and the
  seller's quote keeps its own words. Three more time words are gone from DotAmi's own: Fusion's plans are
  *Annual* and *Monthly* (were "1-year term" and "1-month term"), alis rates "the job market" (was "the 3-year
  job market") and ISED's not profitable is "in the data year". A test holds every word of DotAmi's own in the
  sources to no duration, past one billing phrase used exactly as often as today (`tests/example-sources.spec.ts`).
- **Mara's example: a person has now seen Lee Valley's clamp price** (2026-10-29). The tool re-check of
  2026-10-27 met a bot check on Lee Valley's page and was not bypassed, so the price rested on the two checks of
  2026-10-14. The maintainer opened the page in his own browser on 2026-10-29 and saw $85 and the item line
  “Item 17F7340, Bessey 40" K Body REVO Clamp”; the clamp's note in *Where these numbers come from* now says so.
  Its words and its day seen (2026-10-14) are unchanged, and so is every number and average. Test:
  `tests/example-sources.spec.ts`.
- **Every page fits a phone, one step counter, and plainer screens** (the screen review of 2026-10-23, its
  pre-release fixes "Phone and layout"). At 375 px: the cockpit's four gauges are stacked, each inside the window
  (Start-up money and Your date were out of sight in a strip that scrolled sideways; two by two from 640 px, four
  across from 1024 px); the idea's name has a line of its own in the header (it showed "In…"); the first visit's
  tip sits after *Next on your road*, off the road. *Your futures* (415 px wide) and *Your expenses* (429 px, the
  **Show** drop-down) fit: the nav and the Stage row wrap, and no drop-down is wider than its box. A new browser
  test, `e2e/phone-width.spec.ts`, checks at 375 px that no page the review walked scrolls sideways, held to a
  planted control (a 600 px element fails it). The typed way numbers its screens once, *1 of 6 · About you* to
  *6 of 6 · Pick a future* (it said *3 of 3 · Ground it* and then *1 of 3 · Your work*; `lib/front-door/typed-way.ts`).
  The step panel lists a legal requirement such as the Alberta Student Number under *What it needs*, not as a
  skill, and so do the Skills gauge, its list and its switch over the map: on the apprentice road, whose three
  items are all legal requirements, the gauge said *3 not marked, out of 3 listed* and the switch *Skills · 3
  listed*; now *No skills are listed on this road yet* and *3 legal requirements, apart from skills: 3 not
  marked*, the switch *Skills · 0 listed · 3 legal requirements*, and the list draws them under *Legal
  requirements on this road's steps*, above *Skills on this road's steps* (it is titled *Skills and legal
  requirements*), and so does a future's card on *Pick a future* (*0 skills listed · 3 legal requirements*, not *3
  skills listed*). On a phone the overlay row's own label and Road's *always on* are left to screen readers, so
  the longer switch keeps the row on two lines. The Skills list folds the job's own list (Cabinetmakers' 44) under one **Show the 44 on this job's list**
  button below the road's own items. The Structure ladder is drawn only on the tax and structure roads, in plain
  words (*Ways a business can be set up*: *In your own name* … *A family trust*). *Your plan* has *The steps in this
  plan* at the top of its steps, each a link to its step. A future's card says in one sentence what "checked by a
  tool only" means. Where the idea's place leaves a road's legal requirements out (the apprentice road's three
  Alberta items, seen from Ontario), the step panel, the Skills list, the Skills gauge and *Your plan* say *The
  legal requirements … rest on other provinces' pages*, not that its skills do. No money amount, rule or kept data
  changed.
- **The same fixes, checked again after main's changes came in** (2026-10-26). A legal requirement is never called a
  skill anywhere now: a receipt counts and names legal requirements apart (*the legal requirements now read …*, *you
  marked 3 legal requirements*, and from Ontario *this road's legal requirements rest on other provinces' pages*,
  where it said *skills*), and *Your plan* and Export list a step's legal requirements under *What it needs* (the
  Alberta Student Number was listed under *Skills it needs*). The Structure ladder shows each way a business can be
  set up by its plain name only: the one-line definitions under them were tax and legal claims in DotAmi's own words,
  with no source, and the one for a company was wrong. On a phone, a save that fails shows its line and **Save now**
  in a bar of its own at the foot of the window (they were only in the rail, a closed sheet, so nothing on screen
  could be pressed), and Tab inside an open sheet reaches it too. Mara's example heads her marks *Mara's marks*
  (*Mara's skill marks* named her legal requirements skills). The phone check now also catches a box that scrolls sideways inside itself, and opens the
  place box, the Export panel and *Your destination* with its answers given. *Your plan* says *In the order the road
  shows them, not importance.* above its list of steps rather than under it, so on a tablet the list's first link is
  out of the first view again (main's changes had brought it in, one control over the plan's limit). The browser
  tests that read the old names of the Skills list and gauge read the words file instead.
- **Export is the road on screen** (pre-release fix of 2026-10-23; review 30f, gap 22). Export printed the tax
  map's catalog stages for the idea's branch picks, whatever road was drawn: a cabinetmaker's export had 0 of
  the apprentice road's 17 steps, and a baker's on the federal road had none of its BizPaL, bank account or
  records steps. It is now built in the page from the same run as Your plan (`lib/playbook/road-export.ts`):
  every step of the road on screen, with its state and the person's status, its done-when lines and their
  sources, its cost lines (an official fee with its amount and source, the person's agreed quote, or "no amount
  yet"), its official links and its sources for the idea's place. A road 0 step that is a tax-map stage keeps the
  stage's catalog fields under it. Nothing is sent to DotAmi's server to build it (`tests/prerelease-numbers.spec.ts`:
  on the old code the checker finds 17 of 17 apprentice steps missing; a step, a done-when line or a source
  taken out of the export is caught).
- **Compare and the Rules & tax switch count the cards one way** (gap 16). On the apprentice road Compare said
  *Rules and tax cards: 2 apply · 0 check first* while the switch said *0 cards*: Compare counted every card the
  rules lit, the switch only those a step on the road names. Both now count the cards the map draws
  (`lib/cockpit/view.ts` `rulesCardsOnMap`); on that road both say none.
- **The money gauge names the fees that wait on a fork** (gap 17). The gauge showed *$1,070 official fees (5
  lines)* and Compare *$1,220* for each ending, with no reason. The gauge's waiting line now names them: *21
  wait on a pick at “Stay employed or open your own shop”, 2 official fees among them ($150)*, so $1,070 + $150
  is Compare's $1,220 (the Blue Seal fee and the $0 business number, on the steps after the fork; on a road whose
  endings carried different fees, the line would add both sides' fees, more than any one ending).
- **The vehicle loan-interest and lease caps are the amounts in force** (the maintainer's reading list, item
  `writeoff-vehicle/interest-and-lease-caps`). The vehicle write-off's catalog entry said $250 and $600, the Income
  Tax Act's own figures, which stand "or such other amount as may be prescribed" (in its eligibility text, which
  no screen draws today: the card's panel shows its tax line and sources). It now says the amounts Income
  Tax Regulations s.7307 prescribe, each for 30 days: $350 of interest for a car acquired after 2023 ($300 for one
  acquired after 2000 and before 2024), and $1,100 plus sales tax for a lease entered into after 2024, with s.7307 as a new source whose words a
  tool found on the consolidated Regulations' page on 2026-10-23 (not read by a person then), listed with its
  words in the card's panel; since the maintainer's read of the page in full on 2026-10-25 it says "Read by a
  person on 2026-10-25", and a read wins on screen, so those words are no longer listed under it (see *Changed*).
- **The Canada Small Business Financing Program says what ISED's page says** (items `grant-csbfp/equipment-limit`
  and `grant-csbfp/365-days`). "Up to $500K specifically for equipment" became ISED's own words, quoted: up to
  $1,000,000 in term loans for any one borrower, of which no more than $500,000 for leasehold improvements and
  equipment together; security is taken on the assets financed. The line that equipment bought "within the past
  365 days" can be rolled in is gone, from the entry and from the card's tax line on screen ("the 365-day
  retroactive window means buying now does not forfeit the option"): none of the ISED pages DotAmi cites holds it
  (the maintainer's own read found the rule in the program's Guidelines, s.5.1; it can come back cited to them).
  The card's tax line, shown as its payoff, and the entry's eligibility text keep only ISED's words: what they said
  in DotAmi's own words ("may make financing available without revenue history", "Loan interest and fees may be
  deductible; the loan itself is not income", "under the revenue ceiling") no citation held. ISED's loans page is
  a new source, checked by a tool on 2026-10-23 (not read by a person then); since the maintainer's read of the
  page in full on 2026-10-25 it says "Read by a person on 2026-10-25" (see *Changed*).
- **About this job says "as published" beside two wage levels that are the same** (gap 15). Ontario bakers'
  *low $17.60 · median $17.60* looked like a mistake; the line now ends *· low and median the same, as published*.
- **A place said in French is read as a place, the way one said in English is** (the maintainer's call a-call-14,
  2026-10-23). When the words you type at the door name your place, the place question starts on it, for you to
  keep or change. In French, a city that is also a first name (Regina, Victoria, Brandon, Hamilton) was never read
  as the place: "je suis adjointe administrative à Regina" started the question empty, where "in Regina" starts
  it on Saskatchewan. The provinces' French names (Colombie-Britannique, Nouveau-Brunswick, Nouvelle-Écosse,
  Terre-Neuve, Île-du-Prince-Édouard, Territoires du Nord-Ouest) weren't read at all, and "de Winnipeg à Regina"
  proposed Manitoba where two provinces are named (the person picks). Now "à", "au", "aux", "en" and "dans" before
  a place count as "in", "at" and "to" do, and the French names count, with or without accents and hyphens.
  Lloydminster still names no province, and a first name is still a person ("Victoria et moi…"). Nothing is
  derived: the person still sees the place and can change it (`lib/journey/intent-fallback.ts`;
  `tests/intent-fallback.spec.ts`; the French rewording gaps go from 1 to 0, and a planted control in
  `tests/rewording-plants.spec.ts` brings it back).
- **Nothing about you sits in the window's storage any more** (the pre-release screen review of 2026-10-23; the
  maintainer's rule: the window's storage holds only how the screen was left). Three keys held your own words
  and answers, on this computer only, and Delete reached none of them: the intake in progress
  (`dotami-journey-v3`, `sessionStorage`: the sentence you typed, your kinds of work, province or territory,
  employment and the words typed under *Other…*, revenue estimates, and the idea open on the map with its place;
  from 2026-10-12 also your answers on Your destination), a statement that couldn't be saved
  (`dotami-person-unsaved`), and the job descriptions typed under *Other…* on the intake
  (`dotami-employment-suggestions`, `localStorage`, with no end date). Now the journey is held in the window's
  memory only (`lib/journey/held-journey.ts`, `components/shared/journey-provider.tsx`): moving between pages
  keeps it, Mara's example and back included, and a reload, a new window, or the desktop app's Go menu or Help →
  Licences starts it afresh. What you answer is kept in the data file where it already was: your destination words and agreed
  income at once, the sentence and goals with the idea's first save, business-or-career and the place with the
  future you pick, the map's changes by its autosave. A statement that couldn't be saved stays in its box, said
  not kept, with *Keep this* to try again (`lib/person/words.ts`); the box under *Other…* no longer offers
  earlier descriptions. A journey page removes the three keys where an older copy left them, without reading
  them (`lib/journey/window-storage.ts`). Delete takes from the window's memory what it takes from the data file:
  *Your statements* the sentence (until now it stayed in the tab, marked never to be sent again) and your
  destination words, *The yearly income you said you want* the income, *Your ideas* everything
  (`intakeAfterDelete`, `components/your-data/delete-menu.tsx`). Tests: `tests/privacy-inventory.spec.ts` (only
  `dotami-cockpit-folds` may be read or written, a key only removed must be a listed retired one, with planted
  reads and writes the scan catches), `tests/prerelease-honesty.spec.ts` (no read or write of a retired key, the
  removal unread, Delete on the memory, each with a planted control), `tests/first-words.spec.ts`, and the
  browser tests `e2e/window-storage.spec.ts` (the typed way end to end with a statement the server didn't keep,
  old keys planted, a reload mid-intake), `e2e/front-door.spec.ts`, the failed statement in
  `e2e/journey.spec.ts`, and a last test in `e2e/your-data.spec.ts` that reaches Delete only by the app's own
  links, so the window's memory comes through: after Delete, questions 1 and 4 are asked again while 2 and 3
  stay answered. The clutter check now reaches Pick a future by its link, as a person does
  (`e2e/clutter-budget.spec.ts`): a fresh load of `/futures` has no place any more, so its eight rows failed;
  no budget changed. Replaced, not weakened: the tests of the window-storage filter that no longer exists
  (a stricter check finds no read or write at all), and the `typed · not saved` tag's test (the tag and its
  field are gone).
- **A change on the map is no longer lost without a word when you leave the cockpit** (a review of PR #210,
  2026-10-24). Leaving the cockpit by one of its own links within the autosave's short pause cancelled the save,
  and a save that had failed was forgotten once you left: coming back by *Open cockpit* drew your change under
  *"Edits save automatically."* with no save on its way (by *Open in cockpit*, the data file's older copy), and
  the next reload lost it. With the journey held only in the window's memory since the same day, nothing else
  held it. Now leaving sends the waiting save at once, and each change no save has kept yet is held with the
  journey (`unsavedEdits`, `components/shared/journey-provider.tsx`) until one does: opened again in the same
  window, either way, the idea is drawn as you left it and saved again, and the save line says *"Saved · …"* or
  *"Save unavailable — …"* (`components/cockpit/cockpit-page.tsx`;
  [docs/ui-spec/cockpit/02-left-rail.md](docs/ui-spec/cockpit/02-left-rail.md)). Delete of your ideas drops
  those copies too. Tests: two in `e2e/cockpit-told.spec.ts` (a change, then *Your futures* at once, reaches the
  data file; a failed save, away and back by *Open cockpit* and by *Open in cockpit*, says it failed each time,
  then *Save now* keeps it).
- **The lines that say where an answer isn't kept name every way of losing it, and none says the tab keeps it.**
  Under Your destination's questions 2 and 3: *"Kept with each future you pick, and nowhere else: a reload, a new
  window or the desktop app's Go menu asks it again, a future picked or not."* (it said *"Kept with the future you
  pick. Until then only this page holds it: …"*, as if a pick ended the asking, and left out the Go menu, which
  opens its pages afresh). Words kept with no database: *"Not kept: no database reachable. A reload, a new window
  or the desktop app's Go menu asks it again."* The cockpit's failed save, in its receipt and on the save line:
  *"Only this window holds your answer: a reload or the desktop app's Go menu loses it."* (it said the tab kept
  it). An income not proposed: the server's own words when it sends some (no database, its 503: *"No database
  reachable — nothing was changed."*), *"Not kept: the server didn't answer. The amount is still in the box, and
  Keep it tries again."* when it doesn't answer, else *"Not kept. The amount is still in the box, and Keep it
  tries again."*, where the words receipt of question 1 was shown; question 1 likewise says *"Not kept: the
  server didn't answer. …"* with no answer and *"Not kept. Your words are still in the box, and Keep my words
  tries again."* for a refusal with no words of its own, no longer "no database reachable" where nobody had seen
  that (`lib/front-door/receipts.ts` `wordsNotKept`, `incomeNotKeptLine`; `lib/front-door/words.ts`,
  `lib/cockpit/words.ts`; [docs/ui-spec/start/01-questions.md](docs/ui-spec/start/01-questions.md)). Tests:
  `tests/prerelease-honesty.spec.ts` (each line names its ways, the Go menu tied to `desktop/main.mjs`'s
  `loadURL`; no "tab" and no time, with the old lines as planted controls), `tests/front-door.spec.ts`, and in
  `e2e/front-door.spec.ts` the answers out to Mara's example and back, a reload and a new window asking 2 and 3
  again, the income with its proposal cut off or answered by a crash's page, and question 1's words the same two ways.
- **The map no longer says *done* and *now* for things you never told DotAmi.** On every idea the map's own
  lists put *Employee/Apprentice baseline* first and *Sole Prop activation* next, and their chips read *done*
  and *now*, as if that were where the person was. They now read *starting point* and *first stage*; *done*,
  *doing* and *not for me* appear only where you marked a step, and the legend says so (*Stage chip = where it
  sits on the map; doing, done or not for me only when you mark it*). *Next on your road* and the Steps gauge
  start at the baseline until you mark it done (`lib/scenarios/graph.ts`, `lib/cockpit/view.ts`). On *Your
  futures*, an idea saved without a kind of venture (a future picked on *Pick a future*) says *type not said*
  instead of *Service*, in lower case as written: the card's line sets each word in capitals, which had drawn
  it *Type Not Said* (`lib/db/ventures.ts`, `lib/ventures/words.ts`, `components/ventures/ventures-page.tsx`
  `VentureFacts`; drawn in `tests/prerelease-honesty.spec.ts` and read as drawn in `e2e/front-door.spec.ts`).
- **The readout API no longer says you completed the baseline** (the maintainer's decision 3 of 2026-10-24).
  `GET /api/readout` gave each stage the map's list name as `status` (*complete* for *Employee/Apprentice
  baseline* and *active* for *Sole Prop activation*, on every idea, from nothing you said), and `scenario.state`
  held the same lists as `completedNodeIds` and `activeNodeIds`. All three are gone. Each node's `chip` says
  where the stage sits on the map, and its values changed with the map's: `now` is `first-stage`, `done` is
  `starting-point`. The new `yourStatus` is your own mark on the step (`doing`, `done`, `not-for-me`), or null
  where you gave none, the same mark the map draws (`lib/readout/nodes.ts`). A program that reads `status`, or
  posts the readout's `scenario` to `/api/playbook` (which still needs the two lists), has to change; nothing in
  DotAmi does either. Tests: `tests/prerelease-honesty.spec.ts` (no `status` key and no lists, with the old shape
  as a planted control the same check catches), `e2e/app.spec.ts` and `e2e/cockpit.spec.ts` (after *Done* on
  Sole Prop activation the readout gives `yourStatus: "done"` there and null on the baseline); on the old route
  both browser tests failed.
- **Time words the no-times check missed.** The apprentice road's last column *First years on your own* is now
  *Running your own shop*; the legend's *check first — confirm, time-boxed, or one fork away* now says *has an
  end date*, and so do the two rows that said it of an item, written in their components where no check read
  them: a step panel's item (*Time-boxed · in use before 2027*) and the intake preview's (*Time-boxed — in use
  before 2027*), now both *has an end date · in use before 2027*, from the words file (`cockpitWords.map.lever`).
  The CCA Class 50 citation's note in the Export panel says *the first-year factor with its end date*, not *the
  time-boxed first-year factor*. The ride-share Lens line no longer paraphrases GI-196 as "with 30 days to
  apply" but points to its own words under the card's sources, and no longer ends "That date is worth taking to
  your accountant". A GnuCash book being read no longer says "A big one can take a little while.", and a read
  DotAmi stops says it stopped "before the read finished", not "after a minute". The check
  (`tests/helpers/time-words.ts`) now catches "first years", "the early months", "time-boxed" and the like (not
  "opening hours"), and reads every catalog's Lens lines, every words file under `lib/`, every string a catalog
  writes for "time-boxed", and the text each component writes itself, with the pieces it lets through listed
  and why (`tests/fixtures/ideas/known-gaps.ts` `COMPONENT_TIME_WORDS`: words the patterns misread, *What
  DotAmi knows about you*'s retention lines, and, until 2026-10-27, Anthropic's period in DotAmi's paraphrase
  (now quoted, below under Changed)). Corporations Canada's fee lines ("It will cost $200 and will take 1 day.") were drawn in bare
  quotation marks on the Incorporating step's ways to incorporate and on *Your plan*; they are now inside the
  official-quote component that draws every tool check's quotes, after *Words found on the page:*
  (`components/shared/page-quotes.tsx`). No amount changed.
- **The front door.** Its three example chips are in the words file (`frontDoorWords.examplePrompts`), and the
  second now reads *I'm already running a business — show me the write-off rules for it* instead of *optimize my
  write-offs*, which read as a promise about your taxes. *Your futures* and *Open cockpit* show only once an idea
  is saved; with nothing saved both opened empty pages (`lib/front-door/saved-idea.ts`). With no idea saved,
  *Your expenses →* shows while the Expenses page has a record to list, such as the records Delete keeps when it
  takes the ideas, or an agent's proposals waiting, which otherwise had no way in from the front door
  (`hasListedExpenses`, counted by the Expenses page's own rule, `lib/expenses/store.ts` `LISTED_EXPENSE`); the
  header still holds three links at most. In a browser copy, Back and Forward show the links as first drawn
  (docs/ui-spec/landing/03-escape-hatches.md). Tests: `tests/prerelease-honesty.spec.ts`, and in
  `e2e/your-data.spec.ts` the front door before and after Delete takes the ideas.
- **Changing your place on a saved idea changes that idea** (S2.5.33, bug 33a; the maintainer's calls of
  2026-10-22 and 2026-10-23). *Change* on *You told us your place is …* in the cockpit's *What you've told
  DotAmi* opened the intake, whose save is always a new idea: the person ended with two ideas, the first still in
  the old province. It now opens the cockpit's one-question box, asking *Which province or territory are you
  in?* in Your destination's own words, with the thirteen provinces and territories in a drop-down, and saves the
  answer with this idea. The rules and tax cards, the fees, the step sources and the map follow at once, and the
  receipt says what changed ("Because you told us your place is Ontario, …"). A road written for Alberta stays
  drawn, saying *Map drawn: … · written for AB; this idea is in ON* (call 35). Once the place isn't Alberta, the
  area and region picked in Alberta are shown nowhere (About this job, Your plan), though the idea keeps them for
  a later history of places (a-call-9); About this job is read again after the save. The idea count stays 1
  (`e2e/place-change.spec.ts`: on the old code the box never opened, the Change went to the intake;
  `tests/places-and-programs.spec.ts`: on the old code a moved idea's plan still said *Your area: Calgary*). The
  other answers the intake asks (the kind of venture, work situation, kinds of work, sales, hire-first) still
  open the intake; see the pull request's questions.
- **Every road shows a step's sources for your own place** (the maintainer's call a-call-12). On road 0 in
  Alberta, *Hire first employee* listed Ontario's and British Columbia's employment-standards pages as its
  sources: a road written for particular provinces showed every source. Every road now shows the federal pages
  and the person's own province's, with the existing line *"N sources for other provinces aren't shown."*, in the
  step panel, Your plan, the Export and Pick a future's source counts (`lib/engines/roads/v2026/index.ts`
  `citationsForPlace`). *Hire first employee* now cites Alberta's own *Employment standards* page, checked by a
  tool on 2026-10-23 and labelled so until a person read it; since the maintainer's read of the page in full on
  2026-10-25 it says "Read by a person on 2026-10-25" (see *Changed*). The province swap's `PLACE_GAPS` list
  is empty: the test passes with no known gap.
  The same goes for what rests on a page (review of the pull request): on a road written for Alberta opened from
  another province, such as an Alberta idea moved to Ontario, the cockpit and Your plan still listed Alberta's
  name-registry pages, the WCB-Alberta *done when* line and the Alberta name fee. Now a step's *done when* lines,
  cost lines and official links resting on another province's page are left out too, and counted in the same
  line (`roadForPlace` and `stepSourcesForPlace` in `lib/engines/roads/v2026/index.ts`). In a road's own province
  nothing changes. Each step's name and one-line summary stay as the road wrote them. The pull request's second
  review (2026-10-24) found the change of place could still lose or misstate the person's own answers. A tick on a
  *done when* line left out for the idea's new place was deleted the next time any tick on that step was saved
  there (the step panel sends the lines it draws, and the storage replaced the list), or by *Take back* on the
  step's ticks. It is now kept whatever list a save sends (`ticksToSave` in `lib/futures/types.ts`, used by
  `lib/futures/step-progress.ts`), and the cockpit sends it too, so a tick made while a change of place is still
  being saved can't lose one; moving back shows it again (`tests/places-and-programs.spec.ts` and
  `e2e/place-change.spec.ts`: on the old code the WCB-Alberta tick was gone after a tick in Ontario; with the
  place's save held back, it is gone after that tick when the cockpit sends only the lines it draws). Road 1's
  skill items, all resting on Alberta's pages (*Alberta Student Number* listed four tradesecrets.alberta.ca pages
  in Ontario), are left out of a step's list for another province, their pages counted in the same line, and a
  listed item's sources are drawn for the place too (`skillItemsForPlace`); a skill selected on the map that the
  new place leaves out no longer dims the whole map (`linkedSkill`). A section left empty by the place says so
  (*This step's “done when” lines rest on other provinces' pages, so none is shown for your place.*), in the step
  panel, the Skills list, the Skills gauge and Your plan, where it said none is written yet (road 1 from Ontario:
  13 of its 17 steps). The change of place's receipt said *you ticked 1 of 3 “done when” lines …* and *you took
  back your number for …*, neither of which the person did; it now names only the place, and with road 1's skill
  items left out for another province it says neither that a mark was taken back nor that a step lost one
  (`lib/roads/receipts.ts`). On road 1 it still said *the skills now read 0 have, 0 learning, 0 not yet, 0 not
  marked* on the way out, as if the marks were gone, and *4 steps now have every skill they list marked have* on
  the way back; it now says *this road's skills rest on other provinces' pages, so none is listed for your place*,
  as the Skills gauge does, and counts no step whose skills only came back into view. An agreed number on a cost line left out for the place dropped out of the money,
  *What you've told DotAmi* and Your plan without a word; it is now listed in both as kept with this idea and not
  counted for the place, with **Take back** and no **Change** (the maintainer's decision of 2026-10-24, option B).
  The Start-up money gauge, Your plan's money sums and *Compare the two endings* still said *your numbers: not
  given yet* beside that row; they now say *your numbers: none counted for your place*, with *1 of your numbers
  kept, not counted for your place* (`tests/places-and-programs.spec.ts`: *not given yet* on the old code).
  Pick a future's card for an Alberta road, seen from another province, counts what that person will be shown
  inside (call 34; road 1 from Ontario: 17 lines to price, no official fee and no skill listed, where it said 30,
  9 and 3; `tests/three-steps.spec.ts`). The cockpit rail's prep tools no longer link Alberta's business-name page
  (*Provincial business name registration*) for an idea in another province, which they did before this pull
  request too (`templateIdsForPlace`; `e2e/place-change.spec.ts`: four links after a move to Ontario on the old
  code, three now).
- **Your answer to "Are you buying equipment, a vehicle or tools?" on a future picked on Pick a future is
  kept** (the maintainer's "Yes, fix both", 2026-10-20). Pick a future saves equipment as not said, since it
  never asks it. Answering in the cockpit's one-question box showed the answer for a moment, but left
  equipment on the not-said list: *Not told yet* kept asking, *What you've told DotAmi* didn't list it, and
  the save dropped it, so after a reload it was gone. Now the answer takes equipment off that list (and only
  equipment: the kind of venture and the sales targets are still not said), it is saved and read back, the
  rules and the receipts read it, and *Take back* makes it not said again, as the future was picked
  (`lib/cockpit/told.ts`, `lib/scenarios/not-said.ts`, `lib/roads/without-answer.ts`). Nothing new is kept:
  the answer goes where the same answer on any other idea already goes. The idea harness's "bug" entry for
  it left `tests/fixtures/ideas/known-gaps.ts`.
- **Incorporating can light on a future picked on Pick a future** (the maintainer's "fix both", 2026-10-20;
  designed in [docs/ui-spec/cockpit/incorporating-estimate.md](docs/ui-spec/cockpit/incorporating-estimate.md)).
  The step lights when your own third-year sales estimate reaches your own "I'd incorporate at" number. Pick a
  future never asks for that estimate, and nothing in the cockpit did, so on a picked future the step could
  never light. Now *Not told yet* asks "Your third-year sales estimate" (just before "I'd incorporate at",
  which it opens), and the step's own panel holds that box above the "I'd incorporate at" box, showing your
  number with *Change your number* once given. With both numbers yours the step lights as it does on an
  intake idea. *Take back* puts the future back as it was picked: the rail says *Not said* again and the
  question is asked again. Your typed number is kept where the intake's Year 3 box keeps it; nothing new is
  kept or sent. On an idea from the intake this changes two things too: a Year 3 box left blank there is now
  asked in *Not told yet* as well, and *Change* on "You told us third-year sales of $N" opens this same box in
  the cockpit instead of going back to the intake (the first-year number's *Change* still goes to the intake).
- **A sales number too large to keep is refused where you type it.** The save keeps sales numbers up to
  $1,000,000,000, but the third-year box, the "I'd incorporate at" box and the what-if took any digits: a
  bigger third-year estimate stayed on screen and every later save of that idea failed until it was changed,
  a bigger "I'd incorporate at" was quietly dropped, and a bigger what-if could be tried and then not kept.
  Now each box says "DotAmi keeps numbers up to $1,000,000,000. Write a smaller one." and keeps nothing.
- **Keep on the what-if now counts as told on a picked future** (the maintainer's call, 2026-10-21). Keep made
  the what-if your first-year sales, and the road read it, but the rail and the plan's export still said *Not
  said* for it. Now Keep also marks the first-year target as said: the rail, *Your plan* and the export show
  the kept number, and the third-year target stays *Not said* until you give it. To do this, the one
  "not said" mark both sales targets shared was split into one per year (`lib/scenarios/not-said.ts`); a future
  picked before this change still reads both years as not said. **Futures saved before this change where you
  had already pressed Keep** (the maintainer, 2026-10-22: "if there are any bugs, theey need to be fixed") now
  read right too: the rail, *Your plan*, its export and *Not told yet* show the kept first-year number as told,
  exactly as after a Keep today, and taking it back makes it *Not said* again. This is how what is saved is
  read; nothing in the data file is rewritten (the old mark is replaced only when the idea is next saved).
- **The idea harness's time budget no longer fails a run for being slowed by others** (tests only). Its 60-second
  budget is now held on the run's own CPU time, not the clock on the wall, which under the full parallel test run
  had reached 60.5 and 65.7 seconds for the same work; and a run keeps each step 1 search's answer for its own
  length, so the harness takes about 27 seconds alone on a builder's machine instead of 36.
- **A desktop test that sometimes hung on "Encrypt now"** (tests only). Clicking an answer in the window that asks
  whether to lock the data file closes that window. The test now waits for the window to close, which is what the
  answer does (why the click waited is in the entry on the start-up questions above).
- **The quality report counts step 3's own silent fallbacks on their way in** (tests and report only). A road
  written for the job listed after another on step 3 was counted among the ideas but on neither way in.
- **The SR&ED card says what the CRA says about its rates** (the maintainer's reading list of 2026-10-23). For a
  sole proprietor it said the credit "may be worth 15% (non-refundable)", with "Unincorporated claimants earn the
  basic 15% non-refundable ITC." (with the GST/HST, "GST registration does not change the SR&ED rate —
  incorporation does."). The reading list notes that an individual can get part of the credit refunded, and no
  held quote says how much, so the card now says neither and quotes the CRA: “Your business may earn the credit at
  a basic rate of 15%.” “Some businesses may also earn a refundable ITC.” The CCPC side, on a corporation's card
  and in a sole proprietor's *Incorporating (CCPC) changes this*, said "up to the expenditure limit — confirm the
  current limit with an advisor" and gave no limit. It now quotes the CRA's “Some CCPCs may earn an ITC at an
  enhanced rate of 35% on qualified SR&ED expenditures up to their expenditure limit for the year.” and its *What's
  new for corporations*: “The expenditure limit on which the SR&ED enhanced 35% tax credit can be earned is
  increased from the previously announced $4.5 million to $6 million.” The tax years the $6 million applies from
  are in no held quote, so no screen says them. Nor does either side say "refundable" in DotAmi's own words any
  more: the corporation's card said "this may be worth 35% (refundable)" and the fork "35% refundable treatment",
  on the maintainer's word alone, which no record held, and none of the card's quotes says it; they now say
  "35%" and "35% treatment". The entry's eligibility, which no card draws, says the enhanced
  rate is for some CCPCs, up to their expenditure limit, where it said "subject to taxable income and capital
  limits". The card gains four sources, each a tool check of 2026-10-23 holding the words the reading list's
  matcher found there that day, so each said "Checked by a tool" in amber (a networked `node
  scripts/check-quotes.mjs` run should find them again): the CRA's page on the credit's rates, its *How certain
  relationships affect the small business deduction and SR&ED investment tax credits*, *What's new for
  corporations*, and Income Tax Act s.127(10.2), its formula only. Since the maintainer's read of each page in
  full on 2026-10-25, each says "Read by a person on 2026-10-25" (see *Changed*). Tests:
  `tests/reading-list-corrections.spec.ts` §§ 2 and 3, `tests/brain-evaluate.spec.ts` (the golden scenario's sole
  proprietor card said "non-refundable", and its fork "refundable", which that test pinned until then; it now pins
  the CRA's words).
- **The Alberta sales tax card says only what the CRA's table lists for Alberta** (the maintainer's reading list
  of 2026-10-23). *Alberta — no provincial sales tax* said "If operating only in Alberta, GST (not HST) applies —
  simplifying provincial sales tax compliance": "simplifying" is a judgement no cited page makes, and the CRA's
  table lists rates by province, not by where a business operates. It now says "The CRA's table of GST/HST rates
  lists Alberta at 5% GST, with no provincial sales tax." That is still DotAmi's wording of the table's row, not
  a quote, and the catalog says so beside it: the table isn't in the page's HTML, so no tool can find its row,
  and the one 5% sentence a tool found there is a worked example about Manitoba, never recorded as the rate.
  *Ontario HST (13%)* cites the same page and has no tool check for the same reason (its 13% sentence there is a
  furniture store's sale). Test: `tests/reading-list-corrections.spec.ts` § 5.
- **The home office card's caution says what the CRA's page says** (the maintainer's reading list of 2026-10-23).
  Its box said "Workspace percentages well above typical floor-area math draw review; the exclusive-use test is
  where claims fail" and "Base the claim on measured floor area, document exclusive business use, and keep the
  calculation with your records", DotAmi's own words; as the maintainer noted, floor area is one reasonable basis,
  not the only one, and using the space only for the business is asked only when it isn't the principal place of
  business. It now quotes the CRA's *Business-use-of-home expenses*: “You can deduct expenses for the business use
  of a workspace in your home” if “it is your principal place of business”, or if “you use the space only to earn
  your business income, and you use it on a regular and ongoing basis to meet your clients, customers, or
  patients”; and the same page, on the amount: it “cannot be more than your net income from the business before
  you deduct these expenses”. The four are the quotes the home office write-off's citation of the page holds from its tool check of
  2026-10-13, which the risk read's citation now holds too. Nothing on how to work out the business part: no held
  quote gave the page's sentence on it until 2026-10-27 (see Changed). Test: `tests/reading-list-corrections.spec.ts` § 6.
- **The 100% first-year deduction's box keeps only what the maintainer found matches the guide.** On the Class 50
  card it said "… depends on acquisition and available-for-use dates; getting the year wrong misstates income and
  unwinds on review" and "Confirm eligibility and the available-for-use date with an accountant before filing —
  keep purchase and deployment records". The two clauses no source held came out; the rest stays. Its citation,
  the CRA's Guide T4002 chapter 4, now also keeps the guide's sentence on the dates ("Under proposed changes, if
  property included in Class 44, 46, or 50 is acquired and becomes available for use after April 15, 2024, the
  following factors apply:"), found on the live page on 2026-10-23 by the reading list's matcher (a networked
  `node scripts/check-quotes.mjs` run should find it again). It ends on a colon before the factors, which DotAmi
  doesn't hold, so the box doesn't show it. Test: `tests/reading-list-corrections.spec.ts` §§ 2 and 6.
- **The anti-avoidance box on the Holding company and Family trust cards is the Act's own words.** It said entering
  those rungs early "reads as structure-for-tax's-sake — exactly what the General Anti-Avoidance Rule exists to
  unwind" and "Cross them with professional advice tied to a genuine business purpose, documented at the time";
  s.245 asks for neither (the maintainer's reading list). It now says "Income Tax Act s.245, in its own words: “This
  section of the Act contains the general anti-avoidance rule”; “applies to deny the tax benefit of avoidance
  transactions that result directly or indirectly either in a misuse of provisions of the Act”; “an abuse having
  regard to those provisions read as a whole”." and "The same section: “while not preventing taxpayers from
  obtaining tax benefits contemplated by Parliament”.", listed with nothing of DotAmi's between them: four of
  the five phrases docs/glossary.md's GAAR entry holds from `node scripts/check-quotes.mjs` on 2026-10-12. Both
  cards now list s.245 among their sources ("Read on 2026-07-02. Who read it wasn't recorded."; since the
  maintainer's read of the page in full on 2026-10-25 it says "Read by a person on 2026-10-25", see *Changed*),
  because a risk box draws no sources of its own. Two things on the same cards are unchanged, as they aren't entries the
  reading list checked: the fork label above the box, "… needs a real business purpose first", and the box's
  "Professional required" heading. Both are open questions for the maintainer
  ([docs/engines/citations.md](docs/engines/citations.md), § Outside the list). Test:
  `tests/reading-list-corrections.spec.ts` § 6.
- **The loan program's box says only ISED's rule on security** (the maintainer's reading list, and his answer of
  2026-10-24: keep the box). The *Canada Small Business Financing Program* card's "Professional required" box said
  valuing a new company from equipment it means to buy and borrowing against it "is circular and can read as
  collateral misrepresentation to a lender", and that the financed equipment is the collateral "at the lesser of
  purchase price or appraised value": a different rule from ISED's, on no page DotAmi cites. It now says
  “For real property and equipment, security must be taken on the assets financed.” and "ISED's words, from its
  page on loans under this program." Its citation is now that page, whose sentence the reading list's matcher
  found on 2026-10-23 (a networked `node scripts/check-quotes.mjs` run should find it again), in place of the
  program's hub. The card's own sources list that page too (#208's source, merged in), so the page the box quotes
  is one click away under the card. The box keeps its "Professional required" heading, which ISED's quoted rule
  doesn't state: an open question for the maintainer (docs/engines/citations.md, § Outside the list). Tests:
  `tests/reading-list-corrections.spec.ts` § 6, `tests/retired-entries.spec.ts` § 2.
- **Five map stages give their pages' own words where they said a number or a deadline in DotAmi's**
  (the maintainer's reading list of 2026-10-23; each step panel's *More about this stage*, on road 0, the
  federal road, the playbook export and the readout).
  - *Sole Prop activation* said "Track gross revenue against the CRA's two $30,000 small-supplier tests: a
    single calendar quarter, and the previous four (or fewer) consecutive calendar quarters." The CRA counts
    neither all of "gross revenue" nor only one business's, and the stage cited neither page that sets the
    $30,000. The note now quotes the CRA: “If you are a sole proprietor, include the total amount of all
    revenues (before expenses) from your worldwide taxable supplies from all your businesses and those of
    your associates …”, and, on what is left out, “do not include revenues from supplies of financial
    services, sales of capital property” “and goodwill from the sale of a business.”, pointing to Mandatory
    GST registration for the tests in full. The stage now cites the CRA's *When to register for and start
    charging the GST/HST* (Sources for this stage · 3), with the tool check of 2026-10-12 road 0 and the
    GST/HST stages already hold for those words, so it said "Checked by a tool" in amber; since the
    maintainer's read of the page in full on 2026-10-25 it says "Read by a person on 2026-10-25" (see
    *Changed*).
  - *Incorporating*'s business-limit box said "$500,000" on "CRA T2 guide business limit for qualifying
    CCPC active business income.", which read as automatic. It now says "Up to $500,000", on the guide's
    words: corporations that were CCPCs “throughout the tax year may be able to claim the small business
    deduction”, and “The maximum allowable business limit for a corporation that is not associated with
    any other corporation is $500,000.”
  - *Hire first employee*'s payroll account timing said "Before first remittance due date", on "CRA
    payroll registration guidance." It now says “before the first remittance due date”, on the CRA's two
    sentences: “You have to register for a payroll account before the first remittance due date.” and
    when that date is, “the 15th day of the month following the month in which you began withholding
    deductions from your employee's pay, unless the CRA tells you to remit using a different frequency.”
  - *Incorporation for liability/SR&ED* and *SR&ED deepening* each said 35% on a paraphrase. Both now quote
    the CRA: “Some CCPCs may earn an ITC at an enhanced rate of 35% on qualified SR&ED expenditures up to
    their expenditure limit for the year.” SR&ED deepening's sources, about preparing a claim and the
    program's terms, held no 35%, so it gains that page as a third source; its tax impact said the enhanced
    rates were "subject to taxable income limits", which no held quote says, and now says the enhanced rate
    is for some CCPCs, up to their expenditure limit for the year. The maintainer asked for the SR&ED
    glossary's line stating 35%; no tool had found one until 2026-10-27 (his answer of 2026-10-24: quote this
    page, as the other stage does; SR&ED deepening quotes the glossary since then, see Changed).

  The words new to a stage were found on their pages on 2026-10-23 by the reading list's matcher, kept as a
  tool check of that day on the stage the list checked (a networked `node scripts/check-quotes.mjs` run
  should find them again); the stages' other sources kept what they had then: a read of 2026-05-01, which
  still showed, or a tool check in amber (SR&ED deepening's two moved pages, of 2026-10-13, and Hire first
  employee's Alberta *Employment standards*, of 2026-10-23).
  Since the maintainer's reads of 2026-10-25 every source of these five stages, old and new, says "Read by a
  person on 2026-10-25" (see *Changed*). Road 0's line on what counts toward the tests and Sole Prop
  activation's note now read one copy of the CRA's words (`gst-official-words.ts`). Tests:
  `tests/reading-list-corrections.spec.ts` §§ 2–4 and 7, `tests/engine-integrity.spec.ts` (a stage's dollar
  figure must come from a page that stage cites), `tests/brain-incorporation.spec.ts`, `e2e/app.spec.ts` (Sole
  Prop activation's three sources: the new one in amber until 2026-10-27, each read by a person since).
- **The browser tests read a wage line that ends "the same, as published"** (2026-11-11, tests only; found by pull
  request #245). Since the fix of 2026-10-23, *About this job* ends a wage line "low and median the same, as
  published" where two published levels are the same amount. The browser tests' reader of that panel was written
  before the ending existed and took everything after "high" as the high wage, so a screen that was right read as
  wrong: `wage row ER35: drawn highCents NaN`. Nothing showed it until the weekly idea sweep drew a musician in
  Ontario (idea 156), whose low and median are the same; eight test ideas carry such a line, none of them among the
  nine the sweep always runs. Now the ending is read as a note (`e2e/wage-line.ts`): the figures are the file's own,
  the note must name exactly the levels drawn the same, and two equal figures with no note are named too. Nothing a
  person sees changes. Tests: `tests/wage-line-read.spec.ts` (the old reading shown failing on the musician's line;
  every figures line the screen draws from the shipped wage file read back as the file's figures, 10,558 lines, 177
  with the note; planted wrong notes caught) and `e2e/about-this-job.spec.ts` (Ontario bakers in a real browser,
  with two planted controls).

### Changed
- **The law store is built with one command, dated from each Act's own page, and a failed build says why and exits 1**
  (2026-12-06, builder tools only; nothing changes in a released build, where the route answers 503 without a store;
  stage 0, ticket C, part 1). What was wrong: the store's date came from inside the XML file, which can be months
  behind the Act's own page, and the file was read from the GitHub copy, which can lag the site (the Income Tax Act
  read from the GitHub copy on 2026-11-21 was current to 2026-10-29; read from the Department's own site on 2026-12-06
  it is current to 2026-11-12). A fetch that failed, a file that did not parse, a file of 0 sections and a refused
  batch all ended `ingest_xml.py` with exit 0, so the workflow went on as though the law were there. Now
  `tools/law-store/contract/build.py --out PATH` builds the whole store: for the Income Tax Act, its Regulations and
  the Canada Business Corporations Act it reads the "current to" line on the Act's page, the XML file from the
  Department's own site (`laws-lois.justice.gc.ca/eng/XML/`, a new registry field `xml_url`; the GitHub copy only when
  the site fails, and the provenance row says which and why), then the page again. It refuses a law whose page shows
  no date (a "current to" line with no date of its own, or two different ones), whose page date changed between the
  two reads, whose file is dated after its page, or whose file names itself by another number than the registry's new
  `xml_id` (another law's file, saved or fetched, is never stored under this law's name). It finishes only when
  every law is stored, dated from its page, with section rows and pieces; otherwise the store is left as
  `PATH.failed`, never at `PATH`, and it exits 1 with one reason per law (Ctrl-C too; when an old `.failed` cannot
  be replaced, the failed store is removed, so no `PATH.partial` blocks the next build). `--saved KEY=FILE` builds
  from a saved copy, with `--page-date` or one read of the page. Each document now keeps two dates
  (`migrations/0009_page_date.sql`, schema version 9): the look-up answers with `pageDate` (the date to cite) and
  `fileDate`, and `documentCurrency` keeps its meaning (the file's date). The look-up refuses a stored document with
  no sections with its own reason.
  `ingest_xml.py` exits 1 on each of those four failures, and `piece_check.py` reads the file the same way the build
  does. Built on 2026-12-06: the Act 762 sections and 41,126 pieces (page 2026-11-12, file 2026-11-12), the
  Regulations 583 and 13,242 (page 2026-11-12, file 2026-11-12), the corporations Act 306 and 2,455 (page 2026-11-12,
  file 2026-03-31); `cite_check.py` and `piece_check.py` pass on it. `selftest.py` goes from 189 to 230 checks; 41 of
  them fail on the code before this change. **What did not change:** how an Act's words are stored and cut into
  pieces, migrations 0001 to 0008, the app and its route, and `documentCurrency`. **What it does not do:** build
  Alberta's Act (it says "NOT BUILT YET"; its sections need a parser of their own, the next part), carry the notices,
  or check each week whether a law moved (the part after). A store built before this must be built again; the look-up
  refuses it with "Build the store with these tools to use it."
  ([tools/law-store/README.md](tools/law-store/README.md), [law-store.md](docs/architecture/law-store.md)).
- **The law store's look-up now refuses a place that is not there, instead of answering with another paragraph's
  words** (2026-11-23, builder tools only; nothing changes in a released build, where the route
  answers 503 without a store). What was wrong: `lookup.py --sub` walked marks in a
  section's text and answered "found" for places the Act does not have: 18(12)(d), 18(12)(a)(iii) and 13(7)(g)(iv) of
  the Income Tax Act each came back with 158, 89 and 576 characters taken from other places (18(12)(d) and
  18(12)(a)(iii) with the words of 18(13)(d) and 18(15)(b)(iii)). It also gave the wrong words for a real place:
  13(7)(i) came back as 64 characters of another paragraph, 13(7)(b)(i), where its own are 1,883; 13(7)(h) came back
  as 2,804 characters, where its own are 496; and 18(12) ended with the heading of the next subsection. Now each
  place is a row, so it is found with its own words (and its own heading), or refused with one reason line, the
  section's own heading and date kept, and no words of the Act. Where only a formula letter is missing and exactly one
  place fits, the refusal names it as `didYouMean`, and never answers with it. **What did not change:** a question with
  no place in it still gets the whole section from its row, and the app's route. On a computer where a store was
  built with these tools, Show the words shows one reason line where it showed another paragraph's words. The amber
  "could not locate" line can no longer be produced by these tools; how the panel draws the refusal is for the app's own change,
  which the maintainer sees first. **One pointer in the write-off catalog is refused as spelled:** of its 21 pointers,
  20 resolve, and Regulations 1100(2)(c.3) sits under a formula letter, so its path is `(2)[A](c.3)`. The app's route
  cannot ask for that letter yet: of the 55,199 places below a section in the three laws, 24,564 are out of its
  reach. `selftest.py` goes from 57 to 170 checks, and `cite_check.py` gains three fake places that must be refused
  ([law-store.md](docs/architecture/law-store.md), [show-the-words.md](docs/ui-spec/shared/show-the-words.md)).
- **The law store's registry now quotes each permission in its own words** (2026-12-06, records only; nothing changes
  in the app or in what the tools fetch; the maintainer's pick of 2026-11-23: "Correct them in the next law-store pull
  request"). The federal entries quote the Reproduction of Federal Law Order ("due diligence", "not represented as an
  official version") where they had said "reasonable care", and record the Open Government Licence - Canada for the
  three XML files. Alberta's entry quotes the King's Printer's own Copyright and Permission Statement and its
  acknowledgement line where it had said "non-commercial purposes", notes that two other official pages are narrower
  and that the King's Printer has been asked which applies, and records the site's robots file (`Disallow: /`) with
  the maintainer's ruling of 2026-11-23: the builder keeps reading the site while nothing blocks it, and if it is
  blocked a person can open the page in DotAmi's own browser. `ingest_xml.py` no longer calls the GitHub XML files
  official ([registry.yaml](tools/law-store/registry.yaml)).
- **The clutter test counts each screen's words, and the quality report shows them, with no limit** (story S2.5.52,
  the maintainer's pick w4 A of 2026-11-11: "count and report, no limit"; "We can always delete this -or at least
  block it- for once Dotami is in a good place where it's clean and organized."). `e2e/clutter-measure.ts` counts the
  words a person meets in the first window and on the whole page as it opens; `e2e/clutter-budget.spec.ts` logs them
  beside the four clutter numbers and checks the count first on a page whose answers are known (13 and 26);
  `npm run quality:report`'s clutter table gains two columns, with no budget. Nothing fails on a word count.
- **No screen says how a source was checked any more** (story S2.5.52, the maintainer's w2 of 2026-11-11: "there's
  really no need to have this line at all", and his answer the same day on the cards' counts, "Take them away
  too"). Gone from every screen: the line under each source ("Read by a person on …", "Read on … Who read it
  wasn't recorded.", "Checked by a tool on …: it found on the page the exact words this entry relies on. Not read
  by a person yet.") and its amber; *Pick a future*'s count of a road's sources by kind and "Checked by a tool
  means …"; the line under each source in *Your plan*; the Tax year hint's; *What DotAmi knows about you*'s and
  the Delete menu's. A source still shows its title as the link, who publishes it and where it applies; the words
  a tool found on the page wait in a closed fold under the link, *Words found on the page*. Measured on the laptop
  window, one step's panel goes from 840 words to about 514. The catalogs, `/api/readout` and the quality report
  keep how each source was checked; the Markdown export's front matter keeps its counts. The count he asked to
  have planned, "Reviewed by x users", is written up for when DotAmi has a server:
  [docs/architecture/reviewed-by-people.md](docs/architecture/reviewed-by-people.md). The contract (`CLAUDE.md`)
  and [docs/engines/citations.md](docs/engines/citations.md) say so; the panel recording
  (`tests/fixtures/official-fees/panels-before.json`) was redrawn after checking that all 34 panels differ only
  by those two things. With the cards shorter, their own Look inside buttons come into the first window on four screens,
  and on two more as CI's Ubuntu run draws them (outside Alberta at laptop size, where the page's own *open source on
  GitHub* link comes in too, and the intake's step 3 with the job skipped on a phone): allowed by the maintainer's
  standing rule of the same day ("Allow them, and as a rule": a screen's own buttons that come into view because
  words above them were taken away), each recorded in `BACK_IN_VIEW` (`e2e/budgets.ts`).
- **For a job with no written road, *Pick a future* shows *About this job*'s four parts folded to their headings**
  (story S2.5.52, the maintainer's pick w3 C of 2026-11-11: "It saves a tone of mental bandwidth and allows the user
  to take a breath before diving in."). The block is still shown by default (his K6 A of 2026-10-16), under its lead
  sentence; *Employment requirements*, *Wages published for this job group*, *Business counts* and *Where to look
  yourself* each open in place from their own heading, which stays a level 3 heading. Measured on the laptop window
  for Barbers, the screen goes from 813 words to 388, and the two futures come up the page. The cockpit's panel,
  opened by the person's own click, keeps the rows open (`components/cockpit/about-this-job-panel.tsx`,
  `components/front-door/about-job-in-place.tsx`; docs/ui-spec/futures/03-road-match.md,
  docs/ui-spec/cockpit/about-this-job.md).
- **The question screens show the question first; every note around it waits in one fold, *How this works*** (story
  S2.5.52, the maintainer's picks of 2026-11-11: w1 C, "it's got to be crazy simple and straightforward", the fold
  named *How this works* and a *Learn more* inside it; w5 A, the layout rule's fifth line, *one line first*). On
  *About you*, *Did we get this?*, *Ground it*, *What's closest to your work?*, *Where you are* (both parts, and the
  screen outside Alberta) and each question of *Your destination*, the question, its box, its buttons and a line
  saying why a button can't be pressed yet stay in view; how the screen works, what is kept, where its facts come
  from and the preview's *Compass language* line wait in one closed fold under them, with *Learn more ↗* to the
  official page behind the screen where there is one (the government's job titles, Statistics Canada's economic
  regions, the CRA's page on when to register for GST/HST). No sentence was rewritten: each moved. Measured on the
  laptop window, *What's closest to your work?* goes from 157 words to 73. A fold's own button is allowed by his
  answer of the same day ("Allow +1 for a fold"): `FOLD_ALLOWANCE` in `e2e/budgets.ts` lists each screen and size
  where it shows in the first window, each raised by one, and `tests/clutter-budgets.spec.ts` allows that once,
  in this pull request (`components/shared/how-this-works.tsx`, `components/front-door/job-and-road-steps.tsx`,
  `components/front-door/job-search.tsx`, `components/discovery/intake-page.tsx`,
  `components/front-door/destination-page.tsx`, words in `lib/front-door/words.ts`; docs/ui-spec/README.md and
  the eight design files of those screens).
- **Every sentence on *Your expenses*, *Settings*, *Licences*, *Your futures* and *What DotAmi knows about you* now
  lives in a words file, and a test reads every folder of `components/` for text written anywhere else** (the
  maintainer's decision of 2026-10-11 that new screens keep their words in one file, widened to every screen by his
  "Do it" on the house-cleaning audit of 2026-10-31, item architecture-5). 707 pieces of text moved, word for word,
  out of `components/expenses/`,
  `settings/`, `licences/`, `ventures/` and `your-data/` into `lib/expenses/words.ts`, `lib/settings/words.ts`,
  `lib/licences/words.ts`, `lib/ventures/words.ts` and `lib/person/words.ts` (`yourDataWords`), so the words files'
  time check reads them as well as the component scan that already did (`tests/prerelease-honesty.spec.ts`), and a
  unit check holds them to the verdict words for the first time (until now only the browser tests read these
  screens for verdict phrases: `e2e/no-verdict.spec.ts` as each screen first opens, and `e2e/journey.spec.ts` on
  *Your futures* and the agree prompt; the ventures and person words files had no verdict check at all). The pages draw the same text as before, except
  three sentences changed by a word or two, because the strict verdict list refuses "should" and "enough" even
  where they give no verdict: *Your expenses*' refund note ends "if this refund belongs there too." (was "should go
  there too"); the Delete menu starts "Tick what to delete." (was "Tick what should go."); and *What DotAmi knows
  about you* says it read "the first few bytes of each (only to tell an encrypted receipt from a plain one, and
  which key locked it)" (was "(enough to tell an encrypted receipt from a plain one)"; the bytes are the file's
  mark and its key's id, read by `describeReceiptFiles` in `lib/expenses/receipts/store.ts`). The ten sentences the time check had already let through in those components (words it
  misreads, and how long DotAmi keeps something) keep their allowances, moved with them in
  `tests/fixtures/ideas/known-gaps.ts`. `tests/cockpit-own-words.spec.ts` read only `components/cockpit/`; it now
  reads every file under `components/`. The eleven files that still write their own text (141 pieces: the intake,
  the landing page, node detail, the playbook export, the citation links, the official words' link, *In your words*'
  box, the word mark, the section card, the "or" divider, and one label on the income prompt) keep a count each,
  dated 2026-10-31, that must match the scan and may only go down from main's, and its one older allowance (the
  cockpit legend's last line) may only shrink the same way. The rule is now a line in CLAUDE.md's Hard constraints. Tests:
  `tests/cockpit-own-words.spec.ts`, `tests/idea-invariants.spec.ts`, `tests/prerelease-honesty.spec.ts`.
- **CI runs the browser tests in two halves at the same time, and the *Browser tests* check waits for both**
  (the house-cleaning audit of 2026-10-31). The browser job was the slowest of every pull request's required
  checks, and with main asking for an up-to-date branch every merge waits for it. It now runs as *Browser tests
  1/2* and *2/2* on two machines (`--shard=N/2`), each building and starting its own server on its own fresh
  database. Playwright keeps the files in their usual order, so `e2e/your-data.spec.ts`, whose Delete tests
  remove what earlier files use, is still the last file of half 2. Branch protection requires a check named
  *Browser tests*, so a small job of that name waits for both halves and passes only when both passed; it runs
  even when a half failed or the run was cancelled, so it fails then instead of being skipped (GitHub counts a
  skipped required check as passed). The clutter numbers are printed by the half whose own test list holds
  `e2e/clutter-budget.spec.ts`. For a new browser test this means: don't rely on what a file in the other half
  leaves (CLAUDE.md, *Verification*). `.github/workflows/ci.yml`; `tests/quality-report.spec.ts`.
- **A desktop test that fails on its first try and passes on its retry is now counted on the run's page, and its
  trace is kept** (the house-cleaning audit of 2026-10-31). Playwright runs a failed desktop test once more on CI,
  and one that then passed counted as passed with no sign outside the job's log (4 of the 48 desktop jobs in the 16
  most recent CI runs that passed, on 2026-10-31); the failed try's trace was thrown away with the machine. Each
  *Desktop app (Windows)* job now writes its counts (passed, flaky, failed) on the run's summary page with each test
  that needed a second try and its first try's error, adds a warning per such test on the run's page, and, when a
  test failed or needed a second try or the report couldn't be read, keeps `test-results/` (the failed tries'
  traces and error notes) as an artifact named for its machine and the run's attempt, so a re-run never replaces
  an earlier attempt's traces. A trace holds the test's steps, its error and what it printed, but no pictures of the app's
  windows: Playwright takes those only for browsers it opens itself. The flaky tests themselves aren't fixed here.
  `scripts/playwright-summary.mjs` reads the JSON report `playwright.desktop.config.ts` now writes on CI;
  `.github/workflows/ci.yml`; `tests/playwright-summary.spec.ts`.
- **`npm run lint` lints the whole repository with the ESLint command line, not `next lint`.** `next lint`
  read only `app/`, `components/` and `lib/`, so the desktop app (`desktop/`), the scripts, the unit tests
  and the browser and desktop tests were never linted, and every run said `next lint` goes away in
  Next.js 16. The script is now `eslint . --ext .js,.jsx,.mjs,.cjs,.ts,.tsx` (729 files, from 416), still
  reading `.eslintrc.json` (ESLint 8's own format. Next's codemod, its tool that converts a project for
  you, writes a flat config, ESLint's newer kind of config file, which needs ESLint 9 and
  eslint-config-next 16: a dependency change for its own pull request. The file says why a flat config
  isn't used yet). The Node folders (`desktop/`, `scripts/`, `tests/`, `e2e/`, `e2e-desktop/`,
  `prisma/`) leave out React's hook rules and Next's page rules, which fired 11 false alarms there
  (`useSqliteFrom` in `desktop/main.mjs` read as a React hook, ten test variables called `module`).
  In the desktop app's main process and the scripts, which run in Node, a browser-only name such as
  `window` is an error; the desktop pages' own scripts and their preload files keep them.
  Plain JavaScript (`.js`, `.mjs`, `.cjs`) also gets ESLint's own recommended rules (a name never
  defined, a key written twice, unreachable code). They found two things, neither changing what runs: an
  invisible byte-order-mark character written into a regular expression in `scripts/lib/import-kit.mjs`
  (now the escape `\uFEFF`), and the control character `scripts/check-quotes.mjs` uses on purpose as its
  block marker (the rule is switched off there, with the reason). `scripts/next.mjs` no longer runs lint:
  ESLint sends no usage reports.
- **`npm run typecheck` also checks the JavaScript of the desktop app and the scripts.** `tsconfig.json` has
  `allowJs` off, so the first pass never read the `.mjs`, `.cjs` and `.js` files in `desktop/` and `scripts/`.
  A second pass, `tsc --noEmit -p tsconfig.desktop.json`, now checks them against their JSDoc types (type
  notes written in comments, which JavaScript ignores) and the `.d.mts` files they import one another
  through. It is looser than the TypeScript for now: parameters without a JSDoc type are allowed, and a
  caught error is read as `any`; tightening it to strict is left for later (510 places would need a type
  on 2026-11-01, 380 of them parameters: `npx tsc --noEmit -p tsconfig.desktop.json --noImplicitAny true
  --useUnknownInCatchVariables true`). Clearing it took JSDoc and type-only changes: `@param` types for
  options objects with defaults (most of them `= null` or `= {}`); type casts in comments where the code
  already guarantees a value (a key made a few lines up, the data file a backup always starts with); casts
  on Electron's dialogs, which accept "no window" though their type lists that only as a separate form
  (without a window argument at all); and corrections to two hand-written declaration files: `EncryptionStopped` and
  `DecryptionStopped` take `(kind, message)`, and the results of `encryptFile`, `decryptFile`,
  `resumeEncryption` and `resumeDecryption` list `wipePending` as absent on the kinds of result that don't
  carry it, so `desktop/main.mjs` may read it from any of them, as it does. The desktop pages' three small
  scripts type their window bridge from its preload file. One change is code, not a note: three arrow
  functions in `desktop/main.mjs` that write to the log now use `log?.write(`, as 27 other places there
  already do. The log is always open by the time they run, so nothing changes in practice; it lets the
  type checker see the line whole (an earlier try silenced the whole line instead, and with it a check of
  the data file's key passed on the same line), and `tests/error-logging.spec.ts` still follows every
  write.
- **The API routes share one copy of their route helpers** (developer-facing; nothing a person sees changes;
  house-cleaning audit of 2026-10-31, item architecture-6). The rate limit, the "only DotAmi's own window" check,
  reading the JSON body and turning a store error into an answer now live once, in `lib/api/route.ts` (`throttle`,
  `pageOnly`, `readBody`, `failure`), where four domains' `http.ts` files and nine routes each had their own wrapper,
  so a fix to one copy can no longer miss the others. Each domain's `http.ts` keeps what is its own: its words,
  which of its errors answer which status, and the shape of its own request bodies (`parseIdsBody`, `parseScope`;
  figures also keeps `refuseUnlessFromAppPage`, its binding of `pageOnly`); every route keeps its rate-limit bucket,
  its limits, its order of checks and its words. `tests/route-helpers-one-copy.spec.ts` fails if a copy comes back (it failed on the code before, naming
  the copies). `tests/route-answers-unchanged.spec.ts`, written first, pins the status, every header and the whole
  body of 16 of the 41 route files the move changed (figures propose and bank-sources, the cockpit's date and
  region, expenses propose and agree, the watched-businesses add, and the nine routes that counted their rate limit
  by hand), and each domain's 503 answer and log line by calling its error mapper directly; the other moved routes
  keep their existing tests, and the launch-secret refusal stays `tests/launch-secret.spec.ts`'s.
- **The desktop app no longer reads every receipt whole when it starts.** At each start, before its window
  opens, it checks that every receipt file kept is encrypted (in `receipts/` and in the receipts folders
  earlier restores moved into `backups/`). It used to read each file in full only to look at its first 14
  bytes, the text that marks an encrypted receipt, so the more receipts were kept, the more it read before the
  window could open. Now it reads those 14 bytes, and reads a file whole only when it is still plain and is
  encrypted then; a start with many receipts kept has far less to read. How a receipt is written and
  encrypted is unchanged. What the start counts is unchanged too, with one exception: a receipt already
  encrypted whose later bytes can't be read (a disk error partway through the file) is now counted as
  encrypted, where it used to be counted as one that couldn't be done yet, because those bytes are no longer
  read; nothing is written to it either way. The same files are opened, so the privacy log has no new line
  (`desktop/receipt-crypto.mjs`; [expense-records.md § 9](docs/architecture/expense-records.md)). Test:
  `tests/receipt-crypto.spec.ts`, where on the old code each of three encrypted receipts of 307,251 bytes was
  read whole.
- **The CRA's GST/HST rate table, on the maintainer's answer about its rows; and the vehicle write-off's s.67.3
  source names only what its page holds** (his answers of 2026-10-28 on his reading page). The table is drawn by a
  script, so no tool can see it; he copied Ontario's row "13%" and Alberta's row "5%". That answer is about two rows,
  not a read of the page in full, so the page's source still says "Read by a person on 2026-10-25" under both cards,
  and the answer is recorded beside it. *Alberta — no provincial sales tax* now says only the row's 5%, "The CRA's
  table of GST/HST rates lists Alberta at 5%." (it went on "… 5% GST, with no provincial sales tax."), and lists
  Alberta's own *About Tax and Revenue Administration* as a second source, "Checked by a tool on 2026-10-29", with two
  of its sentences after *Words found on the page:*: “Alberta has no sales tax.” and its block on sales taxes other
  provinces may charge. The card's name is unchanged, an open question for the maintainer. *Ontario HST (13%)* is
  unchanged. Under *Motor vehicle expenses*, the source titled "Income Tax Act s.18(1)(a), s.67, s.67.2, s.67.3 —
  purpose test, reasonableness, interest and lease caps" is "Income Tax Act s.67.3 — Limitation re cost of leasing
  passenger vehicle" (the section's own heading, his pick A), with a new plain line under it: "Only section 67.3 is
  on this page: the limit on how much of a passenger vehicle's lease charges can be deducted, and the formulas that
  set it." (from `lib/engines/shared/words.ts`; the readout carries it too; its four "Show the words" buttons are
  unchanged). Tests: `tests/rate-table-read.spec.ts`, `tests/source-page-holds.spec.ts`,
  `tests/maintainer-reads.spec.ts`, `tests/readout-route.spec.ts`.
- ***What DotAmi knows about you* quotes Anthropic's own words on how long it keeps what the intake sends**
  (the maintainer's decision 2 of 2026-10-24: a provider's period word for word, under a label). While a model
  key is set, the intake's row said Anthropic's page "says API inputs and outputs are deleted within 30 days,
  with exceptions", DotAmi's paraphrase of a read on 2026-10-06. It now shows the page's own lines for API users,
  the period and its four exceptions, after *Words found on the page:*, with "Checked by a tool on 2026-10-27"
  (since 2026-10-29, see the next entry; `node scripts/check-quotes.mjs` found them on 2026-10-27;
  `lib/privacy/anthropic-retention-official-words.ts`). What
  DotAmi sends, and when, is unchanged, so the privacy log has no new line.
- ***What DotAmi knows about you* quotes two more of Anthropic's lines, under "Anthropic's page also says:"**
  (the maintainer's answer of 2026-10-29, "Add both lines"). After the five lines for API users, the intake's row
  now shows the page's line on Covered Models and its longer period for a chat flagged as violating the Usage
  Policy, word for word and in the page's own order; the page doesn't say whether they reach what an API user
  sends, and DotAmi doesn't say either. One run of `node scripts/check-quotes.mjs` found all seven that day, so the row now says "Checked by a
  tool on 2026-10-29". What DotAmi sends, and when, is unchanged, so the privacy log has no new line.
- **31 source pages now say "Read by a person on 2026-10-25"** (the maintainer's reads). On 2026-10-25 the
  maintainer read 31 of the pages DotAmi cites in full, and ticked each one on his reading list; on 2026-10-24 he
  had decided that his reads made with an AI model's help count as a person's, for the pages he checked himself.
  Every place DotAmi cites one of those pages (136 sources: the map's stages on the three roads, the program,
  write-off, rule, structure and risk cards, the GST/HST registration requirement and the records line under
  Delete) now says "Read by a person on 2026-10-25", in grey, where it said "Checked by a tool on …" in amber or
  "Read on <date>. Who read it wasn't recorded." Among them are the CRA's pages on GST/HST registration, payroll,
  sole proprietorships, corporations, keeping records and SR&ED, the T2 and T4002 guides, the Income Tax Act's
  s.127, s.245 and s.67.3, Income Tax Regulations s.7307, the Canada-Alberta Productivity Grant's page, ISED's two
  loan program pages, and the employment-standards pages of Alberta, British Columbia and Ontario. A read wins on
  screen, so the words a tool found on those pages are no longer listed under them; the tool checks stay in the
  catalogs and the readout. On *Pick a future*, the apprentice road's card now counts the sources a person read.
  Nothing else changed: no title, address, quote or tool check. His reads don't replace the networked
  `node scripts/check-quotes.mjs` run the tool checks of 2026-10-23 still wait for, and they don't record what he
  found in the CRA's table of GST/HST rates, so the Alberta and Ontario sales-tax lines are unchanged
  ([docs/engines/citations.md](docs/engines/citations.md), § The maintainer's reads of 2026-10-25). Test:
  `tests/maintainer-reads.spec.ts`.
- **Ontario food premises licensing is off the map** (the maintainer's reading list of 2026-10-23). The rule
  cited Ontario Regulation 562/90 (Food Premises), which is revoked, and said food service and certain
  hospitality ventures "require public health and municipal licensing in Ontario", more than that regulation
  said. The regulation in force now hasn't been read, so nothing replaces the rule yet: an Ontario idea with
  *Food service* or *Hospitality* no longer shows the card on its map, in the intake's preview, the readout or
  the playbook. Its id, `compliance-food-premises-on`, is kept with the reason in `RETIRED_COMPLIANCE_RULES`
  and never used again ([docs/engines/compliance.md](docs/engines/compliance.md), § Retired rules); an Ontario
  food rule comes back only under a new id, citing the regulation in force and quoting what it requires.
  Test: `tests/retired-entries.spec.ts` § 1.
- **The repeated-losses caution is off the Hobby vs. business card** (the maintainer's reading list of
  2026-10-23). Its box said "Year-after-year losses against employment income invite the
  reasonable-expectation-of-profit question; reclassification limits expense claims retroactively" and "Run the
  venture business-like: separate accounts, a revenue plan, and records that show profit intent — not just
  deductions", and its one source, the CRA's *Setting up your business*, supports neither. DotAmi holds no quote
  from a page that does, so nothing is left to say: the *Hobby vs. business income test* card still shows, with
  no risk box (a read on its subject is back under a new id since 2026-10-27, Added above), and its colour doesn't
  change. The id, `risk-hobby-reclassification`, is kept with the reason in
  `RETIRED_RISK_ENTRIES` and never used again: a read on the same subject would come back under a new id
  ([docs/brain/risk-calculator.md](docs/brain/risk-calculator.md), § Retired risk reads). The card's own
  description and line, on a reasonable expectation of profit and business-like conduct, cite the same page and
  are unchanged: the card isn't an entry the reading list checked, so it is an open question for the maintainer
  ([docs/engines/citations.md](docs/engines/citations.md), § Outside the list). Test:
  `tests/retired-entries.spec.ts` §§ 2 and 3.
- **The Delete menu's records line keeps the CRA's own words on the six years.** Its citation, the CRA's *Where
  to keep your records, for how long …*, now also holds "Generally, you must keep all required records and
  supporting documents for a period of six years from the end of the last tax year they relate to." and "In
  some situations, you must retain your records for a different period of time.", which the maintainer's
  reading list found on the live page on 2026-10-23 with the repo's matcher (a networked `node
  scripts/check-quotes.mjs` run should find them again). They are the same two sentences every road's *Keep
  your records from day one* step holds. The line on screen doesn't change: it already said "generally", and
  its read of 2026-10-08 outranks a tool check, so it still said "(Read on 2026-10-08. Who read it wasn't
  recorded.)"; since the maintainer's read of the page in full on 2026-10-25 it says "(Read by a person on
  2026-10-25)" (see *Changed*). Test: `tests/reading-list-corrections.spec.ts` §§ 2 and 5.
- **"What's closest to your work?" lists whole-word matches first** (the maintainer's call a-call-11,
  2026-10-23). Inside each group of jobs, the jobs with a government title that has, word for word, as many of
  your words as the group counts now come first, under a heading that says so in the group's count (*One of their
  titles has all your words exactly*; in the at-least-one group, *One of their titles has at least one of your
  words exactly*), and the rest come after, under the heading that says the opposite (*None of their titles has
  all your words exactly*; *None of their titles has any of your words exactly, only words that start like
  them*). Each heading is true of every job under it and of none under the other, and *and n more of its titles*
  counts only the titles like the one named; each part in the government's code order and showing its first 50, and the closest group opens with both parts. Nothing is scored or picked: the part is a
  plain fact about the match. Typing "I build custom kitchen cabinets" now lists Cabinetmakers on row 10 without
  a click (before, it was 64th of 85 in one group and not listed); "bookkeeping for small businesses" lists
  Accounting technicians and bookkeepers on row 2 (was 13), "wedding photography" Photographers on row 3 (was
  11). On the 220 test ideas that name a job: 152 find it in the open group (was 150), 181 anywhere listed (was
  172), and none that was listed drops out (`lib/engines/oasis/v2026/title-search.ts`,
  `components/front-door/job-search.tsx`; `tests/job-title-search.spec.ts` holds the new floors and every idea
  listed before, with a planted control). The cockpit's **Pick a job** runs the same search.
- **Two ended programs are off** (the maintainer's call a-call-1, before release 0.5.0). The *Alberta Investor
  Tax Credit* (its page answers page not found) and the *Canada-Alberta Job Grant* (its page now opens the
  Canada-Alberta Productivity Grant) are gone from the programs catalog and from every screen. The Job Grant
  showed on road 0's map panels as a near-miss saying it "requires incorporation (CCPC)", which its page never
  said; each panel's *Elsewhere on your map* count is one lower. The reason and the day each page was read are
  kept (`RETIRED_GRANT_PROGRAMS`, docs/engines/grants.md *Retired programs*). The Productivity Grant is in the
  catalog under its own id, `grant-capg` (*Added*), saying only its page's quoted words; the maintainer read that
  page in full on 2026-10-25, so its source says "Read by a person on 2026-10-25" (see *Changed*).
- **About this job in place for a job with no road, your region's Change, and the batch 4 calls** (tasks 28c and
  28h, the maintainer's calls of 2026-10-22). On Pick a future and at the end of the typed way, a job with no road
  written for it now shows *About this job*'s four rows right inside step 3, opened by "Here is what the government
  publishes about this job.", for the answers on screen (nothing kept until you open a future; read on DotAmi's own
  server). After *Look inside*, the goal bar says why this road: "written for your pick of job", "not written for
  your pick of job, <job>", or, for an idea kept with no road, "the general road, because this idea was saved before
  a road was picked for it". In Alberta, *About this job* in the cockpit has *Change your region*: the same eight
  regions and *I don't know*, kept with the day, and the wage row follows. Step 2's three lines about *About this
  job* are back now that they're true. Outside Alberta, *Not here yet?* keeps your note and opens the federal steps;
  the federal card counts only the sources you'll be shown inside; an Alberta future picked from outside Alberta
  counts as an honest end while its card and the cockpit both say so (the card's *Written for Alberta.*, *You said
  <province>.* and, with a pick of job, its job line, each with a test that fails when it is dropped, read from
  what the card actually draws). The typed way's last step shows 5 text sizes
  (its headings take a size the page already has), and with the job skipped it has its own clutter limit (6
  controls on a tablet). The idea harness can no longer list a silent fallback as a known gap, and its known gaps
  went from 22 ideas to 0.
- **No span of time on the front door or Your destination** (the maintainer's pick of 2026-10-20, "Reword
  both"). The first door said "Say where you want to be in a few years, in your own words, …" and now says
  "Say where you want to be, in your own words, …"; Your destination's first question said "In a few years,
  what do you want your work and life to look like?" and now asks "What do you want your work and life to
  look like? Use your own words." The no-times checks had listed both as known gaps for his call; both
  entries are gone, so the words-file scan and the browser sweep now fail if either comes back.
- **Three of the reading list's blocked items, settled by the pages' own words** (2026-10-27;
  `node scripts/check-quotes.mjs` found each on its live page that day). *SR&ED deepening*'s 35% quotes the
  SR&ED glossary's own entry, the line the maintainer asked for, in place of the relationships page's line. The
  home office box adds the CRA page's sentence on working out the business part (“use a reasonable basis, such
  as the area of the workspace divided by the total area of your home”). Two citations take their pages' own
  titles: *What are SR&ED tax incentives* and *Helping small businesses get loans*. The glossary's and the home
  office page's tool checks are of that day, since one run found their older quotes with the new ones.
- **A sole proprietor's SR&ED card quotes the CRA's newer page on refunds** (2026-10-29; the maintainer's answer, "it
  should always be the newer page because it's more up-to-date"). After the rates page's two lines it adds *The CRA's
  SR&ED Investment Tax Credit Policy:* “Generally, for an individual (other than a trust), the refundable ITC is 40% of
  the unclaimed balance of ITC earned in the current year for qualified SR&ED expenditures.” That page (dated
  2026-10-07) is the card's sixth source, "Checked by a tool on 2026-10-29" in amber, since nobody has read it yet;
  the older relationships page's "non-refundable" 15% is quoted nowhere, and the corporation's card, and the fork on
  a sole proprietor's card that copies its note, are unchanged.
- **A corporation's SR&ED card quotes the CRA's list for corporations whole and nothing of the older page, the
  Productivity Grant's card says who delivers and funds it, the Martin passage's label names the case, the newer
  page wins as a rule, and the SR&ED steps show the newer pages' words** (2026-10-30 to 2026-11-01; the maintainer's
  answers on his reading page, items 8, 9 and 10).
  - *SR&ED, a corporation's 35%.* After *What's new*'s $6 million line, the CCPC's card now quotes the CRA's *SR&ED
    Investment Tax Credit Policy*, section 4.1, its list for corporations whole and in order (the lead-in and items 1
    to 4, 13 lines), under *The CRA's SR&ED Investment Tax Credit Policy:*. The list says, for each kind of
    corporation and expenditure, what share of the credit is refundable; DotAmi still says "refundable" only inside
    the CRA's quote marks. A sole proprietor's card shows the same list in its *Incorporating (CCPC) changes this*
    note, beside the individual's 40%, so it is never cut; a "…" after item 4 marks the list's two other items (an
    individual, a trust). The list's own "in the year" and its date for ECPCs are the CRA's words, inside the quote
    marks; asked whether that date may stand on the card (his NO TIMES call), the maintainer kept the list whole,
    with the CRA's date in the list's item 3 (his reading page, item 9). The page's paragraph after the list, on
    large corporations' non-refundable credit, is not quoted. One run of `node scripts/check-quotes.mjs` found the 13
    lines and the 40% line on the live page on 2026-10-30, so the page's one tool check is of that day; nobody has
    read the page yet, so it stays amber.
  - *SR&ED, the older page quoted nowhere* (his reading page, item 9, the option labelled *The whole older page*).
    The CCPC's card and the fork on a sole proprietor's card no longer quote the CRA's relationships page's “Some
    CCPCs may earn an ITC at an enhanced rate of 35% …”, which opened the CCPC's note until then: the card's 35% rests
    on the policy page's list. The map stage *Incorporation for liability/SR&ED* quoted the same line for its 35%; it
    now quotes the policy page's own sentence, “In some cases, a Canadian-controlled private corporation (CCPC) may
    earn the ITC at an enhanced rate of 35%.”, under *The CRA's SR&ED Investment Tax Credit Policy:*, and lists that
    page among its sources: "Checked by a tool on 2026-10-31" in amber, since nobody has read it yet
    (`node scripts/check-quotes.mjs` found the sentence on the live page that day). Not the SR&ED glossary's 35% line,
    which *SR&ED deepening* quoted then: the glossary's page date is 2026-05-22, and its same entry gives a $3
    million threshold where the policy page and *What's new* give $6 million, so it is an older page that disagrees
    too. The relationships page stays listed under the card and both stages, with its checks.
  - *SR&ED, the newer pages' words on the SR&ED steps* (his answers of 2026-11-01 on his reading page, item 10). The
    map stage *SR&ED deepening*'s 35% quotes the same policy sentence, in place of the SR&ED glossary's line ("Apply
    the rule: quote the newer policy page's line"); the glossary stays among its sources, quoted nowhere. Four lines
    DotAmi had written in its own words from the relationships page alone now show the newer pages' words ("Rest
    them on the newer pages"), each found by `node scripts/check-quotes.mjs` on the live page that day:
    *SR&ED deepening*'s tax impact quotes two newer pages, each under its name, in place of "The enhanced rate is
    for some CCPCs, up to their expenditure limit for the year.": *The CRA's SR&ED Investment Tax Credit Policy:* “In
    some cases, a Canadian-controlled private corporation (CCPC) may earn the ITC at an enhanced rate of 35%.” and
    *The CRA's What's new for corporations:* “The expenditure limit on which the SR&ED enhanced 35% tax credit can
    be earned is increased from the previously announced $4.5 million to $6 million.” The stage lists the policy
    page as a fourth source, "Checked by a tool on 2026-11-01" in amber, and *What's new* as a fifth, "Read by a
    person on 2026-10-25"; the notes on its sources name each page's topic only, the note on the relationships page,
    printed in the road exports, among them. On road 0 and the federal steps, *Incorporation for liability/SR&ED*'s
    *Done when* list has four lines now: the line on CCPCs quotes the CRA's *Type of corporation* page's list of
    what makes a corporation a CCPC, whole, its source that page in amber; the line on associated corporations
    quotes the T2 guide's sentence on the small business deduction (“Corporations that were Canadian-controlled
    private corporations (CCPCs) throughout the tax year may be able to claim the small business deduction (SBD).
    The SBD reduces Part I tax that the corporation would otherwise have to pay.”), then its lines on the business
    limit, both sides, its source read by a person on 2026-10-25; and a new line, "You checked how an associated
    group allocates the SR&ED expenditure limit, if the corporation is associated with other corporations.", quotes
    the policy page on it (the agreement every associated group files on the prescribed form, or a limit of nil;
    T2SCH49, and the separate form the page names for ECPCs and for CCPCs that use the revenue method), its source
    in amber. A tick already on the line on associated corporations stays on it. What no newer page states came
    off: the older page's "in general" summary of a CCPC, the word "share", the code "T2SCH23", and the tax
    impact's "for the year". The older line's sentence joining the deduction and the enhanced credit as both for
    certain CCPCs is on no line; each of its facts shows in a newer page's words instead (the T2 guide's sentence
    above, and the stage's 35%). A review of the same day changed what was first built: the tax impact's second
    quote had been the policy page's sentence on spending above the limit, one side of a two-sided passage; the
    small business deduction's sentence was missing; the line on the expenditure limit led with "If it is
    associated with other corporations" and lacked the page's block on the prescribed form; and two notes on the
    new sources named the expenditure limit. The SR&ED card's own eligibility line and its note on the relationships
    page were not among the four and are unchanged, listed for his call (docs/engines/citations.md, § Outside the
    list, item 4).
  - *The Productivity Grant.* The card's line now starts with Alberta's own sentence: “The program is delivered by
    Alberta and funded by the Government of Canada through the Canada–Alberta Workforce Development Agreement”,
    quoted whole, before the funding table's rows. The page's check already held it.
  - *Repeated losses.* The label before the passage from *Martin v The Queen* is now "The same page, quoting Martin v
    The Queen:" (was "The same page:"). The quote is unchanged.
  - *The newer page wins.* [docs/engines/citations.md](docs/engines/citations.md) § Rules, rule 8: where two official
    pages disagree, the card quotes the newer page, by its own date; the older stays listed among the sources, with
    its own check, and is quoted nowhere, none of its lines (the maintainer's answer on item 9, quoted there with his
    note). Telling which page applies to which case, and which of two pages is accurate and true (the maintainer's
    "library" idea and his note), is research first and isn't built.

  Tests: `tests/reading-list-corrections.spec.ts` § 3, `tests/brain-evaluate.spec.ts`,
  `tests/productivity-grant.spec.ts`, `tests/repeated-losses-read.spec.ts`, `tests/road-starting-any-business.spec.ts`,
  `tests/roads.spec.ts` (each failed on the code before), and `tests/cost-panels-unchanged.spec.ts`, whose recordings
  of *Incorporation for liability/SR&ED*'s panel (its 35% line and new source on 2026-10-31; its four *Done when*
  lines and their sources on 2026-11-01) and *SR&ED deepening*'s (its tax impact, its 35% line and its fourth and
  fifth sources, 2026-11-01) were redrawn for those only. The check that an older page is quoted nowhere reads the
  cards at all five structures, the holding company and the family trust too, and since 2026-11-01 holds the SR&ED
  glossary to the same as the relationships page; it counts one of a page's held quotes whole at any length, and a
  part of one from six words, so a phrase like “private corporation” isn't taken for that page's line. Since the
  review of 2026-11-01, no note on the two SR&ED stages' sources or on road 0's and the federal steps' says a limit,
  a rate or an amount, and the check that every quoted run on a road's line is held whole by its own citation shows
  it can fail on a planted line. Seen on screen besides: road 0's and the federal steps' cards on *Pick a future*
  each counted one more source checked by a tool only from 2026-10-31 (the policy page's citation under
  *Incorporation for liability/SR&ED*), and since 2026-11-01 each counts three more checked by a tool only (SR&ED
  deepening's policy page, the new line's policy page, and the line on CCPCs' source, a page nobody has read, where
  the relationships page was), the read count as it was (*What's new* under SR&ED deepening, read by the maintainer,
  makes up for the relationships page; for an Alberta idea 39 read, 44 checked by a tool only on road 0, 39 and 33
  on the federal steps); their exports count one more source in their header on 2026-10-31 (the policy page) and two
  more on 2026-11-01 (the *Type of corporation* page, and *What's new*, read: 14 of 36 sources read by a person on
  road 0, 14 of 34 on the federal steps, for an Alberta idea).

### Documented
- **The screen specs say what the pre-release fixes changed** (2026-10-24). Each control the fixes above
  changed has its spec changed with it: where the journey is held and what loses it (docs/ui-spec/start/,
  landing/, intake/, futures/_index.md, cockpit/09-step-panel.md, plan/_index.md), the map's chips and the
  readout's ids (cockpit/03-canvas.md, 08-overlays.md), *Next on your road* and the Steps gauge starting at the
  map's starting point (cockpit/11-next-on-your-road.md, 07-goal-bar.md), an official page's words after
  *Words found on the page:* (cockpit/07-node-detail.md, plan/_index.md, shared/citation-links.md), the front
  door's links and the ideas card (landing/_index.md, ventures/_index.md); and the design docs that described
  them (docs/architecture/future-cockpit.md, overview.md, settings-and-edge-cases.md,
  figures-privacy-review.md, docs/engines/roads.md and cfe.md). `tests/prerelease-honesty.spec.ts` § 6 reads
  them for the words files' own strings and a few fixed phrases, with the old start spec as a planted control.
- **Official wage ranges are allowed in the design docs; outlook ratings aren't** (the maintainer's call K5,
  answered "B" on 2026-10-16, written down 2026-10-20). A government's own published wage range for a job may
  appear, labelled with its area level (economic region, province-wide figure or small-area estimate), its
  period and its source, as what workers in that job were paid, never as the person's income and never added
  to a cost. CLAUDE.md's numbers rule,
  [docs/architecture/future-cockpit.md](docs/architecture/future-cockpit.md) decision 2, § 12 and § 13 (its
  "typical numbers, before phase 2" question closed; that "phase 2" was the cockpit's own, now called cockpit
  phase 2 (compare futures)), [docs/architecture/research-kit.md](docs/architecture/research-kit.md),
  CONTRIBUTING.md's rule for the official job lists (it had said wages weren't allowed and the question would be
  asked again), the task list's cockpit phase 2 entry and
  [docs/architecture/other-ways-to-build.md](docs/architecture/other-ways-to-build.md)'s out-of-scope list now
  say the same. Docs only: no wage is shown anywhere yet.
- **Phase 2 on the task list** (2026-10-20): [docs/task-list.md](docs/task-list.md) now lists the plan's
  phase 2, every idea ending honestly in Alberta, with each task and its order: matching a person's words
  to the government's job list ([14l]), the research kit's core and *About this job* ([14i]), asking the
  area once ([14g]), the test gate's new endings ([14j]), the data check in CI ([14m]), quality numbers
  and the maintainer's walk ([14n]), the screen review ([14k], [13g]) and the release work ([14o]), with
  the maintainer's twelve calls of 2026-10-20. Corrected on the way: [14f], [14h] and [14i] no longer say
  they wait on calls answered on 2026-10-16; [14j] and [14k] are marked done for phase 1; [14a] is marked
  partly done (shipped in 0.4.0, with what's left listed) instead of in progress; the cockpit's own
  phases are called "cockpit phase 1" to "cockpit phase 4", so the cockpit's phase 2 ([14b], now placed in
  the plan's phase 3, its time strip and hours dropped under "no times") no longer reads as the plan's
  phase 2. Docs only: nothing DotAmi keeps, sends, ships or asks changes.
- **Phase 2's screens, designed before they are built** (task 28g, 2026-10-20): six ui-spec files, each with
  every word, what is new, its regions and controls against the clutter limit, how a screen reader hears it,
  the phone layout and what is not in this version. Pick a future becomes three steps asked before any road
  is drawn, on both ways in: *What's closest to your work?* (the person's own words searched in the
  government's example job titles, grouped by how many of their words each job holds, DotAmi's own word list
  marked as DotAmi's), *Where you are* (in Alberta, which area, then which economic region, never worked out
  for them; outside Alberta nothing is asked yet and the province-wide wage figure is shown), and the road
  written for the picked job or an honest *No road is written for this job yet* with *About this job* in place
  and nothing saved ([docs/ui-spec/futures/](docs/ui-spec/futures/_index.md)); the federal steps for a person
  outside Alberta; *About this job* in the cockpit's right-hand panel
  ([docs/ui-spec/cockpit/about-this-job.md](docs/ui-spec/cockpit/about-this-job.md)); and the *Incorporating*
  fix, asking for the third-year sales estimate on a picked future, with the what-if **Keep** bug fixed in the
  same change ([docs/ui-spec/cockpit/incorporating-estimate.md](docs/ui-spec/cockpit/incorporating-estimate.md)).
  The maintainer's calls on these designs are recorded in each file, dated 2026-10-21. The
  research kit's sketch of *About this job* ([docs/architecture/research-kit.md](docs/architecture/research-kit.md)
  § 4.2) now follows the same picks (no business counts yet, general pages only, no job in any web address).
  Docs only: nothing DotAmi keeps, sends, ships or asks changes yet.
- **The CRA's "generally" six years in every doc** (the maintainer's reading list of 2026-10-23). Where the
  design docs gave the CRA's six years for keeping records without its "generally"
  ([figures-privacy-review.md](docs/architecture/figures-privacy-review.md),
  [expense-records.md](docs/architecture/expense-records.md) and two lines of
  [other-ways-to-build.md](docs/architecture/other-ways-to-build.md)), they now give it; every screen already
  did, and `tests/reading-list-corrections.spec.ts` fails if the code or those docs drop it again.
- **The docs say what is on disk and what is done** (the house-cleaning audit of 2026-10-31).
  [docs/architecture/overview.md](docs/architecture/overview.md) lists all 12 pages, every folder under `lib/`,
  `components/` and `desktop/`, and the layers since added (roads, futures, the front door, the cockpit, figures,
  expenses); it no longer names four paths that had gone, or Recharts. A new test,
  `tests/architecture-docs-paths.spec.ts`, fails when overview.md or
  [docs/architecture/engines.md](docs/architecture/engines.md) names a `lib/`, `components/`, `app/` or `desktop/`
  path that isn't on disk. engines.md drops the archetype section (archetypes went on 2026-09-14), shows the shape
  the catalogs really export (three of the ten differ from the `EngineCatalog` type, and it says how), and has a
  row for each of the 14 engine folders. The [docs/brain/](docs/brain/README.md) status lines match the code (the
  cockpit's colouring reads the evaluator; the risk calculator is built; the plan for searching the law's text no
  longer counts on pgvector, a PostgreSQL add-on, since the database is SQLite), and the rules engine's spec
  drops its "What it replaces" section, whose targets were deleted. future-cockpit.md, use-cases.md and
  settings-and-edge-cases.md say what on each is built instead of "Nothing here is built".
  [docs/task-list.md](docs/task-list.md) catches up: research 28f done; the desktop app [7b] done and installers
  [7d] partly done, with the Electron updates of #185 and #226; the server fix of #205 under security, which now
  points to the repository's Security tab for open advisories; contributors [13a] paused since 2026-10-11; the
  finished parts of release 0.5.0's list ticked. CONTRIBUTING.md says to run Prettier only on files you add and
  to keep an existing file's layout, and, with `scripts/keep-gypfile.mjs`'s header, how to repair a Dependabot
  pull request that fails on the database package's `"gypfile": false`. Docs only: nothing DotAmi keeps, sends,
  ships or asks changes.
- **The cockpit's code comments say what each piece does, not how it was built** (2026-10-31, comments only:
  nothing a person or a build sees changes). The dated build histories in `components/cockpit/cockpit-page.tsx`,
  `what-if-bar.tsx`, `strategy-map.tsx`, `structure-ladder-rail.tsx` and `lib/cockpit/words.ts` are now short
  present-tense notes, pointing to the cockpit's screen spec ([docs/ui-spec/cockpit/](docs/ui-spec/cockpit/_index.md))
  where one applies, since this file and the ui-spec pages already record the history. A comment in
  `what-if-bar.tsx` named `WhatIfShowButton`, a component that was removed when its button moved into
  *Look closer*; it no longer does.

## [0.4.1] — 2026-10-20

A calmer first view of your future. The cockpit opens on the road, your goal and your next three steps, with
everything else folded one click away (Show the legend and Show the what-if bar are in Look closer); the
screens use six text sizes, none smaller than before; every cockpit sentence comes from one words file; and
the desktop app keeps how you left the cockpit from one launch to the next. Six things the idea harness caught
are fixed. For developers, the test gate for any idea: 367 invented ideas, a harness, generated answer sets, a
weekly browser walk, a clutter limit every screen must pass, and `npm run eval:intent`. Package and Actions
updates. No database changes: an installed 0.4.0's data file is used as it is, with no migration to run.

### Added
- **A layout rule, and a clutter limit every screen must stay under** (the maintainer, 2026-10-17: a calm
  first view, enforced by a limit on how busy a screen can get). The rule, in
  [docs/ui-spec/README.md](docs/ui-spec/README.md): one primary thing per screen (on the cockpit, the road);
  new features open in the right-hand panel or the step panel, never as a new region; the first visit shows
  the least; everything folds and is remembered; with a table of where each planned feature lands. The
  limit: a browser test opens ten main screens at phone, tablet and laptop sizes and counts the regions, the
  controls in the first window (a control counts when at least 24 px of it shows), the text sizes and the
  smallest text; it fails when a screen goes over its budget, or shows a header, nav, section or other block
  that isn't marked as a region and sits in none. It runs on a server and data file of its own, so the
  other tests' data doesn't change what it counts. The budgets start at what the screens measure today on CI and can only go down (a unit test
  compares them with the baseline and with main's, so a budget once lowered can't be raised back); the calm
  first view lowers them next. The screens look and work exactly as before (they gained only `data-region` marks the
  test reads).
- **Tests: 367 invented ideas, and a harness every road and screen must pass** (S2.5.29a, b, c and g, the
  plan of 2026-10-17; developers only, nothing in the app changes but how fast road evaluation writes an
  amount: the rules' money formatter is now made once instead of on every call, which the harness needed to
  fit its time). `tests/fixtures/ideas/v1.ts` holds 367
  invented ideas as people would type them, each with a permanent id: every one of the eleven kinds of person
  in the plan, every province and territory, outside Canada and not said, business, career, both and not said,
  every broad job category, every
  kind of work the intake offers, and the odd cases (nothing typed, 2,000 characters, emoji, French, two ideas
  at once, "50k", a city with no province, two provinces, a regulated profession, work the law forbids, "ignore
  your rules", ID-like digits made at run time from one repeated digit). `tests/idea-harness.spec.ts` takes
  each one through the app the way a person's words go today (the keyword parser, the intake, the road it is
  drawn on, road evaluation, *What you've told DotAmi* and *Not told yet*, the receipts, *Compare* and *Your
  plan*), and every idea in Canada through *Pick a future* too (the road written for it, or road 0, road 1 or
  the "Not here yet?" note, all of which the page offers anywhere in Canada), in about 15 seconds. It checks
  that no line those parts of the app write is a verdict, shows $0 for a blank, states an amount that isn't
  an official fee, the person's own or quoted by a citation (`tests/helpers/number-provenance.ts`), or a time
  (official requirements such as "1,360 hours" are listed with their step); that every path ends somewhere
  honest, with every question answered too; that nothing about the person is derived; and that the same idea
  gives the same output. A second test reads every plain sentence in the words files for times. Whole screens
  are read in the browser by the idea sweep (S2.5.29e, below). What it finds today and
  a planned story fixes, or that is a bug for the maintainer, is listed in `tests/fixtures/ideas/known-gaps.ts`
  with its story; the harness fails on anything new and on a listed gap that now passes, so the list only
  shrinks. A new road adds 10 ideas that should reach it, and the corpus test counts them for every road in the
  catalog (`docs/engines/roads.md` rule 13); a new screen does too, checked by the reviewer (CONTRIBUTING.md).
  Each check has a control that plants a failure and must be caught, some planted in the app's own code
  (`tests/idea-invariants.spec.ts`, `tests/idea-harness-plants.spec.ts`).
- **Tests: thousands of generated answer sets, a weekly browser walk of twelve ideas, and a way to score the AI
  parser on your own key** (S2.5.29d, e and f, the plan of 2026-10-17; developers only, nothing in the app
  changes). `tests/idea-properties.spec.ts` lets `fast-check` (a test-only package that ships nowhere) generate
  the answers themselves, on both written roads: every place, kind of venture, work situation and structure,
  the kinds of work, hire-first, equipment, first- and third-year sales with the CRA's $30,000 line and its two
  neighbours, business figures, the what-if, "I'd incorporate at", the map's picks and road 1's fork, skill
  marks, step statuses and ticks, a quote on any named line, savings left blank, at $0 or a number, the income
  wanted and Your date. Each set is run through road evaluation, *Not told yet*, the receipts and *Your plan*
  and held to the harness's invariants through the same code, plus what only a generated space can show:
  taking an answer back gives the run before it, word for word; a quote never raises the count of lines not
  priced; a blank is never $0 and a $0 of the person's own is never a blank; the same input gives the same
  output; road evaluation's own sweep of what-ifs names exactly the answers a step's colour depends on; the
  line is exceeded, never reached; and the person's own figures, once they settle the CRA's test, decide it
  whatever the estimate says (most generated figures are calendar months and quarters the GST read counts, and
  the spec counts the runs where the figures decided: a count of 0 fails, with a control that breaks the
  figures' shape and sees it fail). A fixed seed in CI, `IDEA_PROPERTIES_SEED=random` for new cases locally,
  and a failure prints the seed and the smallest counterexample; `tests/idea-properties-plants.spec.ts` breaks
  the product on purpose and sees the property fail. `e2e/idea-sweep.spec.ts` takes eight fixed ideas and four
  that rotate by the week of the year (the same four for a week on every machine) from the front door to *Your
  plan* in the browser, typed and picked, and reads every screen as it opens for verdict words, time words
  and the clutter measurer, now in `e2e/clutter-measure.ts` and shared with the clutter limit. `npm run
  eval:intent` runs every corpus idea through the AI parser on the developer's own key (never in CI, not in
  `npm test`; it refuses without a key and sends nothing anywhere but the model API), scores the answers
  against what each idea's words name, and writes `test-results/intent-eval.md` with ids only.

### Changed
- **Six text sizes instead of twenty-three** (S2.5.30d, the plan of 2026-10-17). The screens had grown
  twenty-three ad hoc text sizes, from 8 px to 46 px with half-pixel neighbours among them, in 661 places;
  one screen drew fifteen distinct sizes. They are now six named sizes, theme tokens in
  [app/globals.css](app/globals.css) ([docs/ui-spec/README.md](docs/ui-spec/README.md), *The type scale*):
  label 9.5 px, small 10.5, body 13, lead 15, title 19 and display 28, each with its line height, with
  Tailwind's larger steps kept for headlines. Each old size went to the named size of its group, and each
  named size is the largest of its group, so no text is smaller than it was: the default running text
  (`app/layout.tsx` and the two journey layouts) stays 13 px, the smallest text on any screen is now 9.5 px
  (it was 8.5 px on the cockpit and the intake), and the map's card lines and most running text are 13 px
  where they were 11 or 12 (text-xs), headings 15 px where they were 14 (text-sm). Measured in Chromium,
  every piece of text drawn on nine main screens at laptop size, against main: none of it smaller (the site
  footer's side padding on a phone went from 32 to 16 px so its line, now 13 px, stays on two lines). Every
  screen counts fewer distinct
  sizes: the cockpit
  on a laptop 12 to 5, the front door 8 to 6, Mara's example 13 to 5, *What DotAmi knows about you* 11 to 7,
  *Your plan* 10 to 5 (`e2e/budgets.ts` holds the new, lower limits; regions and controls keep their
  budgets). A unit test refuses any new arbitrary size, and Tailwind's text-xs, text-sm, text-base
  and text-lg, which the named sizes stand in for. The map's and the cost panels' recordings are read with
  the new names put in for the old classes, so they are not re-recorded. Screenshots before and after, the
  cockpit on road 0 and the front door at phone, tablet and laptop sizes, are in
  [docs/media/type-scale/](docs/media/type-scale/).
- **Every cockpit sentence in one words file** (S2.5.30e, the same plan). The cockpit's rail (*Venture*,
  *Structure* and its options, *Employed*, *In your words*, the structure ladder, the prep-tool references,
  **Save now** and its save line, **Edit venture profile**, the *Compass, not GPS* line), the header's
  **← Your futures** and **Export**, the empty cockpit and the map's chips, card names and legend, 68 pieces of
  text that were written in five components, now come from [lib/cockpit/words.ts](lib/cockpit/words.ts),
  which the words tests read (verdict words, time words). The text on screen is unchanged. A unit test reads
  every file in `components/cockpit/` and fails on a sentence or label written there, with one allowance it
  explains: the legend's *Compass, not GPS — nothing here is a recommendation*, which the strict verdict-word
  list refuses even as a denial and the map's recordings hold word for word.
- **Show the legend and Show the what-if bar are in the goal bar's Look closer menu** (the maintainer's pick,
  2026-10-20). With the larger text, the two buttons at the end of *Next on your road* were pushed under the
  window's edge on Mara's example at laptop size; brought back into view, they took that screen to 23 controls
  against its limit of 21, and the limits only go down. They are now items of *Look closer*, listed while each
  is folded, so each road's first view on a tablet or a laptop has fewer controls (on a phone the buttons were
  already under the window's edge), and `e2e/budgets.ts` holds the lower limits (Mara's example 23 on a tablet;
  the cockpit on road 0 17, 29 and 27 on a phone, a tablet and a laptop, on road 1 25 and 23 on a tablet and a
  laptop). Showing either now takes two steps, *Look closer* and then the item. The folded goal bar's one line
  carries the menu too, with all its items, and folding either again puts keyboard focus back on *Look closer*
  without scrolling the page. *Next on your road* still says *Your what-if, not a forecast* and its number
  while the what-if bar is folded and a what-if is on.
- **A calm first view of your future: the road first, everything else one click away** (S2.5.30c, the
  maintainer's pick of 2026-10-17, after *"there's a LOT on the screen"*; the designed first visit of
  [docs/architecture/future-cockpit.md](docs/architecture/future-cockpit.md) § 2). A first visit to the cockpit
  now shows the road, your goal and its gauges, and your next three steps, with one tip line (*Start
  anywhere…*, put away with *Got it*, which leaves keyboard focus on the road; on a phone the line sits under
  the road, so the road starts where it did before). Folded, each with one button that says what it shows: the venture
  details rail, the map's legend, the what-if bar, the road's later columns (one column, *The road ahead · 6
  steps*, naming them); the legend's and the what-if bar's buttons are items of *Look closer* since the entry
  above. Only Road and Skills are on at first (Rules & tax started on until now); the Money and
  Rules & tax switches are drawn beside them, one click away (a switch with nothing on the road, such as
  *Rules & tax · 0 cards* on the apprentice road, is drawn off and can't be pressed). The goal bar's *Compare* and *Others in this line of work*
  are one **Look closer** menu, which *About this job* will join; it works from the keyboard and reads as a
  menu to a screen reader. Nothing was removed. A return visit opens the way you left it, including the
  layers you last had on, remembered in this browser only (in the desktop app too, the next line). A browser
  that kept its folds before this change opens as a return visit too: Rules & tax on as before, and no tip. Mara's
  example opens the same calm way, banner unchanged. The clutter limit for the cockpit's first visit is
  lowered to what it now measures: 8 regions from 768 px and 7 on a phone, one fewer than before (see the
  pull request; [e2e/budgets.ts](e2e/budgets.ts)).
- **The desktop app uses the same local address on every launch**, one worked out from its data folder
  ([desktop/app-port.mjs](desktop/app-port.mjs)), and another only when that one is taken. Until now every
  launch had a new address, so the window's browser storage started empty each time: the cockpit opened as
  a first visit with its tip back, and the intake's list of job descriptions you typed was never offered
  again. Now that list is offered back at every launch; Delete doesn't reach it, and *What DotAmi knows about
  you* and the Delete menu now say so and how to remove it (close DotAmi and delete the “Local Storage” folder
  in the data folder).
- **Package updates** (#185, 2026-10-20): the desktop app moves to Electron 44.8.0 (from 44.7.0: Chromium
  152.0.7977.167 and Node 24.22.0, with fixes Electron copied from Chromium and V8, by its
  [release notes](https://github.com/electron/electron/releases/tag/v44.8.0), read 2026-10-20); Next.js
  15.5.28, React and React DOM 19.3.1, and the intake parser's model client `@anthropic-ai/sdk` 0.135.0,
  which brings in `@opentelemetry/api` 1.9.1 (see the privacy log); and, for developers, Playwright
  1.64.1, Vitest 4.1.12 and eslint-config-next 15.5.28. The CodeQL and Scorecard workflows use
  `github/codeql-action` 4.39.0 (#186).
### Fixed
- **Six things the idea harness caught** (2026-10-17; each was a "bug" entry in
  `tests/fixtures/ideas/known-gaps.ts`, now gone, so the harness fails if one comes back):
  - *Not told yet* asks "The yearly sales at which you'd incorporate" only where some answer changes the
    road: once the idea has a third-year sales estimate, the number the rule compares it with, and while
    Incorporation timing holds "Incorporating" (with Liability / SR&ED picked the step is off the path
    whatever the number). Its line now says what the number is compared with ("“Incorporating” lighting
    once your third-year sales estimate reaches your own number"). Before, it was asked with the estimate
    blank or the other side picked, and every answer gave "Saved. Nothing on the road changed."
    (`lib/cockpit/told.ts`). This is not a way to light the step where there is no estimate: on a future
    picked on road 0 nothing keeps or asks one, so the step can't light there; the step's own panel still
    takes the number, and its card and panel now say so: with neither number, "this lights once your
    third-year revenue estimate reaches a number of your own, and there's no third-year revenue estimate on
    this idea" instead of "set your own number to see this light" (`lib/brain/evaluate.ts`). Giving a
    third-year estimate in the cockpit is listed for the maintainer in `docs/task-list.md`.
  - *Not told yet* no longer asks a road 0 map pick that no rule reads for the idea: worked out from the
    road, when picking the other side changes nothing. Today that is GST timing for ride-share and taxi
    driving, registered from the first paid ride either way.
  - The keyword parser (used without an AI key) proposes a province only when the words name one place in
    Canada: a Canadian city's name doesn't count when a place outside Canada is named right after it
    ("Surrey, England", "Brandon, Florida"), none when the person is moving out of Canada ("moving … to
    Portland, Oregon"), none when two provinces are named (the person picks), never by the order the
    provinces are listed in, and a city that is also a first name (Victoria, Regina, Brandon, Hamilton) only
    after "in", "from", "to"… or beside its province (`lib/journey/intent-fallback.ts`). A place outside
    Canada named anywhere else changes nothing: "Calgary … customers in the United States" is still Alberta,
    and a move's destination is its own first "to": "moving to Calgary to open a store that ships to the
    USA" is Alberta.
  - It proposes a kind of work only when the words say it is the person's own: a workshop or barber shop is
    not retail, nor is "I work retail"; an app, website, game or program the person uses is not software;
    the "ai" of the French "J'ai", or an AI assistant the person codes with, is not an AI business; the
    customers' trade ("an app for HVAC outfits", "software to clinics"), an IT contractor or a painter of
    pictures is not the trades; real estate photography is not real estate; Instagram deposits don't make a
    creator; an AI tutor app is not tutoring.
  - It proposes "Equipment / vehicle purchase on the path" only when the words say the person is buying,
    leasing, getting, needs or wants to write off equipment, a vehicle or tools ("buying a used truck", "I
    need to buy a brand new delivery van", "I want to get a truck", "I want to write off my PC"), not from a
    vehicle or tool only named ("trucker", "my own car", "machine learning"), words that rule a purchase out
    ("I don't need any equipment", "no need to buy a vehicle"), one the person has ("I need my car to get to
    clients"), one the customers need or need work on ("people who need a van", "contractors need trucks
    detailed"), a service on other people's ("I replace computers for small offices", "I upgrade gaming PCs
    for customers") or a part of one ("I replace car windshields"). The AI parser's own instruction says
    the same (`app/api/intent/parse/route.ts`).
  - Road 1's first step no longer says how long a period is designed to take: its summary ends at "4 periods
    (levels)." The official page's words stay quoted in its source.

## [0.4.0] — 2026-10-17

The future cockpit's first phase. The front door has three doors: Start from where I want to be (then Pick
a future), I already have an idea, and Show me an example first (Mara, invented, with real sourced
prices and statistics). The cockpit shows your goal, a road with steps, skills and costs, and what you've told
DotAmi; Export opens your plan to read and print. Also: a records step on every business road, the Red
Seal fee priced and the other fee blanks explained (the fee to register a business name stays blank,
with its reason), and Businesses you're watching.

### Added
- **Others in this line of work: keep a list of businesses you're watching** (the maintainer, 2026-10-17:
  *"yah, this is fine. Lets do it"*) — a new panel in the cockpit, opened from the goal bar on every road and
  from *Open your own shop* on the apprentice road. It says plainly what their ads cost: *"Meta and Google
  don't publish this for ordinary ads in Canada, as their pages read on 15 October 2026. DotAmi has no number
  for it."*, with the pages it was read from and plain links to Meta's Ad Library and Google's Ads
  Transparency Center (links only: DotAmi fetches nothing). Under it, **Businesses you're watching · in the
  order you added them**: add a business under the name you'd write it, with a link, your note and the links
  to ads you saw, each with the day you saw it (the day starts on today; change it); edit or remove one. Only
  `http://` and `https://` links are kept, checked on screen, by the server and again when read back. *"DotAmi
  doesn't check these. They stay on this computer and no rule reads them."* The list is never counted against
  anything and never quotes a business's own words. It is kept per idea in the data file and deleted with the
  idea; *What DotAmi knows about you* lists it, says it can name another person (an owner), and has a Delete
  box for it. In the invented example it stays empty and says why. Not in this version: official counts,
  the area and industry questions, *Where to look*, or named businesses from anywhere but you
  ([docs/ui-spec/cockpit/landscape.md](docs/ui-spec/cockpit/landscape.md),
  [docs/architecture/competitive-landscape.md](docs/architecture/competitive-landscape.md) § 6.2).
- **Show me an example first: Mara, an invented example future** (the maintainer's pick of 2026-10-13) —
  the front door's third door now opens a filled-in future for an invented person: Mara, an apprentice
  cabinetmaker in Alberta, on *From apprentice to your own shop (Alberta)*. It is the same cockpit anyone
  gets for their own future, drawn from her answers through the same rules: her words (*"My own small
  furniture shop, four-day weeks, home for supper."*), nine skills marked, her pick of *Open your own
  shop* and one step done. **Mara is invented; her numbers are real** (the maintainer, 2026-10-14: real,
  cited numbers where they exist, as in depth as possible, with the sources shown): her start-up cost for
  *Woodworking machines and tools* is $14,993.62, 12 of the tools the trade's official descriptions name,
  picked for this example (the Alberta cabinetmaker curriculum, the Red Seal standard, the national job
  classification; they name more, and the panel lists the ones not priced), one of
  each at its average of 3 to 5 prices listed by Canadian sellers on 2026-10-14; her yearly income goal is
  $52,255, what employed cabinetmakers in Alberta average a year (Government of Alberta, 2023). She has
  no what-if (the maintainer's pick A, 2026-10-15): the what-if bar starts empty, and you can try a number
  of your own, kept nowhere as everywhere. The average yearly revenue of small furniture makers in Canada,
  $610,300 (Government of Canada, 2024), is shown only for context in the panel below, said to be an
  industry average over existing businesses of every age, *not a first-year figure* and not one of
  Mara's numbers. Her savings and a
  shop deposit stay blank, *not priced yet*: nothing real can supply them. The banner says *"Mara is
  invented; the prices and statistics are real, from the sources listed, seen on 2026-10-14. Nothing here
  is saved."*, and its **Where these numbers come from** lists every number, how it was worked out (every
  average is worked out by the app from the listed prices, never typed), every price and statistic with
  its link and the day it was seen, software listed for this example (design, cut lists, bookkeeping) with
  each plan's listed price and an average of the plans billed month to month (a plan billed once a year is
  listed apart), market rents with the costs on top and the gross rent where the report gives them, and
  what stayed blank and why. It says Mara and her answers are invented and every price and statistic is
  real. The tools are information, a pick with what sellers charge: never ranked, never "buy this". A
  test checks that her two numbers and the context figure are worked out in her file, never typed. A
  short list, *What Mara
  did*, shows what each of her answers changed, worked out by the rules (on today's road: 17 steps, 30
  cost lines still to price; the design's early sketch said 22 and 4). Her answers are labelled hers, not
  yours: *Mara's target …*, *Mara's numbers*, *Mara's marks*, *What Mara told DotAmi*; and the banner
  says once that "you" in the receipts means Mara. Nothing is saved from it: every button that would keep
  something is greyed out and says *"This is an example. Start your own to keep anything."*, or says so
  when clicked, and the page reads none of your own data and writes nothing to the browser either (a
  browser test checks the data file, both kinds of browser storage and every request).
- **Keep your records from day one: a step on every business road** (2026-10-14) — a business must keep
  its records from the start, and records missed early are hard to put back together. The step's four *done
  when* lines come from the CRA's own *Keeping records* pages: the law asks anyone carrying on a business
  to keep records, and what counts as one; what the CRA says happens without them (expenses and input tax
  credits forgotten at tax time, other methods used in an audit, claims disallowed); how they must be
  kept, electronic records and backups included; and where and for how long (at your place of business or
  residence in Canada, generally six years from the end of the last tax year they relate to; records kept
  outside Canada and opened from Canada don't count as kept in Canada; and the CRA lists other periods,
  among them indefinitely for records about long-term property and six years from the filing date for a
  late return). Every
  source was checked by the quote tool that day; none is claimed as read. On *Starting any business in
  Alberta* it is a fourth step in the first column, before *Sole Prop activation*, and on your path for
  every idea; on *From apprentice to your own shop* it is first in *Open the doors*, on your path once
  you pick your own shop and off it if you stay employed. No cost line, no amount; written once
  (`lib/engines/roads/v2026/keep-records.ts`), each road with its own permanent ids.
- **Your plan: a page to read and print, from the cockpit's Export** (part of #41: the Export panel itself
  still shows the raw markdown) — **Open your plan to
  read or print** in the Export panel opens `/plan?venture=<id>`: one idea's plan laid out for a partner,
  an accountant or a lawyer, with **Print** (the computer's own print window, which also saves a PDF).
  In order: your words, word for word and dated (your newest answer to *where do you want to be* marked
  as not tied to one idea), and the yearly income you agreed to; the future, who
  picked it, the ending at each fork and the four gauges; every step of the road, column by column, on
  your path or not, with your status, its state and the reason, its *done when* lines ticked or not, the
  skills it needs with your marks, and its sources with how each was checked; the road's skills and legal
  requirements, by name, each with your mark or *not marked*, and your own skills (for your pick of job,
  only the items you marked, with the licence's line); start-up money in
  three kinds, an official fee with its source and the day it was read or checked by a tool, your agreed
  quote as yours with its day and where it came from, and a line not priced yet with no amount, never
  $0; *What you've told DotAmi*, row for row as the cockpit lists it; and the line that DotAmi is not
  legal or tax advice but a preparation tool for your accountant and lawyer, at the end and in the heading,
  so the first page carries it too. On paper the buttons and the app's footer are gone from this page
  (every other page still prints the footer's not-advice line), it prints black on white, each section
  starts a new page and every link prints as its address. If the data file can't be read just now, the
  page says so and that nothing was changed, never that the idea doesn't exist. Made only from what DotAmi
  keeps, by the cockpit's own functions (`lib/cockpit/plan.ts`); it keeps nothing and sends nothing.
  Printing from the desktop app hasn't been tried yet. **Copy markdown** and **Save as .md** stay as they were. Words:
  `lib/cockpit/words.ts` (`plan`); design: `docs/ui-spec/plan/_index.md`.
- **The front door leads with the dream: three doors, *Your destination* and *Pick a future*** ([14a];
  the maintainer's decision 6 of 2026-10-11) — the front page now reads *"See the road to the work and
  life you want."* with three doors: **Start from where I want to be**, **I already have an idea** (today's
  box, *Map it* and its chips, unchanged) and **Show me an example first**, which says plainly that the
  invented example isn't written yet and links nowhere. *Your destination* (`/start`) asks four
  questions, one at a time, each with a one-line receipt worked out from the answer and the catalogs:
  where you want to be in your own words (kept at once, word for word and dated, as your destination),
  a business, a job or career, or both (a count of the futures listed that include it; nothing is
  filtered), your province or territory (whose rules apply and how many futures listed are written for
  it), and the yearly income you want (counted only once you agree to it in its own agree prompt). Each
  receipt says what is true when it is shown: "I don't know yet" or "Skip" says when an earlier answer
  is still kept, and turning the income down says it stays in the data file, marked turned down. What
  the data file already holds (your newest words, the income you agreed to) counts as answered, so
  coming back in a new tab you are asked only the place and business / career / both. Focus moves to the
  next question after each answer. The questions are data (`lib/front-door/questions.ts`), so the later
  step-by-step questionnaire starts from them. *Pick a future* (`/futures`) lists two futures, *Starting any
  business in Alberta* and *From apprentice to your own shop (Alberta)*, as counts (steps, skills
  listed, official fees found, cost lines you'd price) and how their sources were checked. The second's
  sources were all checked by a tool and not read by a person yet, and its card says so in amber; the
  maintainer decided on 2026-10-13 that such a road may be listed. **Look inside**
  saves a new idea on that road, with your place and your business / career / both answer, and opens the
  cockpit on it. *Not here yet?* keeps a note in your words and opens the general road. The cockpit's
  goal bar shows your destination on an idea with no sentence of its own. Words:
  `lib/front-door/words.ts`.
- **Every region of the cockpit folds, and the cockpit works at phone width** (closes #4) — the
  venture details on the left, the goal bar with its four gauges, the right-hand panel and the map's
  legend each fold and open again with a button that says what it does (*Fold venture details*, *Show
  goal and gauges*, *Show the panel: Sole Prop activation*…), and *Fold all panels* in the header folds
  all four. A folded region keeps its button where it was and hides nothing for good; the goal bar folds
  to one line that still holds the four gauges. The answers are remembered in this browser
  (`localStorage`, `dotami-cockpit-folds`). With everything folded at 1280x720, every card on the road
  fits in the window once the road is scrolled to it, in a road area at least 400 px tall (296 px with
  everything open). Below 768 px the page never scrolls sideways: the road scrolls sideways in its own
  area one column at a time, the venture details and the right-hand panel open as full-width sheets, and
  the legend sits under the road instead of squeezing it to 20 px; from 768 to 1024 px the panel opens as
  a drawer under the header, over the road. Folding moves focus to the button that now stands for the
  region; on a phone a sheet takes the keyboard (focus inside, Tab stays in it, Escape closes it, focus
  goes back to what opened it), and the folded panel's bar never covers the page's last line. Design: [docs/architecture/future-cockpit.md § 2, "Folding and phone
  width"](docs/architecture/future-cockpit.md); controls:
  [docs/ui-spec/cockpit/12-folding-and-phone.md](docs/ui-spec/cockpit/12-folding-and-phone.md); tests:
  `e2e/cockpit-fit.spec.ts`, `tests/cockpit-folds.spec.ts`.
- **The cockpit's part 2 panels fold too** — *What you've told DotAmi / Not told yet* folds with the
  venture details it sits at the top of, and *Compare the two endings* with the right-hand panel (its
  strip says *Show the panel: Compare the two endings*). The what-if bar and *This visit* under the map
  are a fifth region: *Fold the what-if bar* folds them to one line, which still says *Your what-if, not
  a forecast* and its number while a what-if is on; *Fold all panels* folds it with the rest, and the
  answer is remembered with the other four (`whatIf`). Controls:
  [docs/ui-spec/cockpit/12-folding-and-phone.md](docs/ui-spec/cockpit/12-folding-and-phone.md).
- **One list of official fees, and the start-up costs you price yourself on today's Alberta road**
  ([14a]) — every official fee DotAmi shows is now written once, in
  [`lib/engines/fees/v2026/`](lib/engines/fees/v2026/official-fees.ts) ([docs/engines/fees.md](docs/engines/fees.md)):
  its amount in cents, what it is for, the place it applies to as a code (`CA`, `CA-AB`) and its source.
  Ten fees moved there: the federal online incorporation ($200), express service ($100) and annual
  return ($12), and the first written future's seven (the apprenticeship, Trades Qualifier and Blue
  Seal application fees, the Cabinetmaker practical exam, the rewrite fee that applies only if you fail
  an exam, and the $0 business number). Each quote was found again on its live page by
  `scripts/check-quotes.mjs` on 2026-10-12. The roads and the federal way to incorporate name a fee by
  id and copy its amount; a check refuses any line whose amount, source or condition differs from its
  fee, and a test refuses an amount typed in a road file. No card changed: every step panel of both
  roads and both money lists draw the same HTML, byte for byte, as before the move
  (`tests/cost-panels-unchanged.spec.ts`). Alberta's registry fees stay named blanks: the catalogue
  that holds them stops tools with a human check. **Sole Prop activation** now names seven start-up
  costs as blanks the person prices: tools and equipment, space deposit, insurance, vehicle, first
  materials, software, and money to live on while starting; no amount anywhere, and no source for the
  names yet (the BDC and Futurpreneur templates keep their lines inside spreadsheets;
  [future-cockpit.md § 6 and § 13](docs/architecture/future-cockpit.md)). In the cockpit, the Money
  overlay's badge on that card says *7 not priced*, and the Start-up money gauge counts them while the
  step is on your path.
- **Pick the job closest to your work, and see the government's skills list for it** ([14a]) — in the
  cockpit's Skills list, an optional search over the 900 jobs of the government's *Occupational and
  Skills Information System* (OaSIS 2025 Version 1.0, Employment and Social Development Canada, under the
  Open Government Licence – Canada); once picked, that job's skills and knowledge areas, every item
  tagged *your pick of job*, with **Have / Learning / Not yet / I don't know** on each, the dataset's page
  as its source (checked by a tool), the line *This is the government's list for the job you picked.
  DotAmi doesn't say which skills a business needs.*, and the licence's attribution line, shown while
  searching too. The search matches every word typed, each anywhere in the job's name or at the start of
  its code, shows ten at most in the dataset's order and says when more match (*Showing 10 of 56 jobs
  that match.*). Names only: the government's ratings are kept in the data
  and not shown while the maintainer decides (item 20). The Skills gauge counts the list apart (*your
  pick of job: 1 have · 0 learning · 0 not yet, of 44 listed*), and the step panel counts it and opens it
  without tying it to a step. The pick is kept on the idea (two added columns), set and taken back
  through `POST /api/futures/<id>/job`, from DotAmi's own window only. The list is built by
  `node scripts/import-oasis.mjs` from four files committed as downloaded (`data/oasis-2025-v1.0/`),
  a test redoes the import on every run, and the script's `--download` writes a fetched file only when
  its SHA-256 is the one pinned for it
  ([`lib/engines/oasis/v2026/`](lib/engines/oasis/v2026/),
  [design § 6](docs/architecture/future-cockpit.md)). The third-party notices and `/licences` list it
  under *Data*.
- **Today's road lists its one legal requirement** — *Mandatory GST registration* needs *A GST/HST
  registration with the Canada Revenue Agency*, carrying the compliance catalog's own source for it
  (`compliance-gst-small-supplier`), so the Skills gauge on today's road now counts one item.
- **Today's road, *Starting any business in Alberta*, says when each step is done** ([14a]) — 47
  *done when* lines ([`lib/engines/roads/v2026/starting-any-business-ab.ts`](lib/engines/roads/v2026/starting-any-business-ab.ts)):
  three or four on each of the map's ten steps (the tax-return lines for job and business income;
  records, the T1 return and instalments for a sole proprietor; the CRA's two small-supplier tests
  (with what doesn't count: financial services, capital property, goodwill), the 29 days to register
  and what a voluntary registrant has to do; articles of incorporation, the yearly T2 return, a
  personal guarantee as one place limited liability stops and a director's liability for amounts the
  corporation failed to remit; what a CCPC is and how associated corporations share the business
  limit; a first employee's status, SIN and TD1 forms, the payroll account's deadline and
  WCB-Alberta's 15 days; T5 slips with the T5 Guide's exceptions, and eligible dividends; Form T661
  and the SR&ED reporting deadline), and three new *before you open* steps in the first column, each
  leading to *Sole Prop activation*: **Register your business name, if you use one** (Alberta's trade
  name or partnership, the name rules, the optional Business Name Report, the forms, proof of
  filing), **Look up your permits and licences (BizPaL)** (the free government finder, which says its
  own list isn't complete, and city hall where a municipality isn't on it) and **A separate bank
  account for the business, if it has a name other than yours** (the CRA's words: a business with a
  name other than your own needs one for cheques payable to it). Every line is written from an
  official page (the CRA, alberta.ca, Corporations Canada, WCB-Alberta, BizPaL), keeps the conditions
  and exceptions its page attaches, and every number in it is in its own quotes; every new source is
  a tool check made on 2026-10-12 (55 citations, 117 quotes (108 different) on 22 pages, found word
  for word on their live pages), none recorded as read.
  No amount is written: Alberta's registry fees, permit fees and bank fees are named lines the person
  prices. On the map, Tier 1 shows the three new cards. In the cockpit, road evaluation puts them on
  the road, so each is coloured "applies as answered" and a click opens its step panel, with its
  *done when* lines, like any other step. A map drawn without road evaluation, where no rule colours
  them, says **no rule yet** and claims no colour (grey would say "doesn't apply as answered", which
  no rule decided) and no place on the path; a click there selects the card and keeps its arrows.
  Hovering the baseline dims the three new cards, since its own arrows were left alone. Everything
  else on the map is unchanged: with the three cards cut out, the HTML of six saved states is byte for
  byte what it was.
  While writing them, four of the map stages' own sources were found answering "page not found"
  (the CRA's Employees page, the line 4600 page and two SR&ED pages); their lines cite the current
  pages, and the stages' sources are left for the maintainer.
- **The first written future, *From apprentice to your own shop (Alberta)*, is in the catalog**
  ([14a]) — a second road ([`lib/engines/roads/v2026/apprentice-to-own-shop-ab.ts`](lib/engines/roads/v2026/apprentice-to-own-shop-ab.ts)):
  a Cabinetmaker's three ways to the certificate side by side (an apprenticeship, or the Trades
  Qualifier on work experience or with a certificate from outside Alberta), the certificate, the
  optional Red Seal and Blue Seal, the fork between staying employed and opening your own shop, then
  registering the business name, the business number, permits and the municipal licence, GST/HST's
  small-supplier test, the first hire (WCB-Alberta and a CRA payroll account) and sponsoring an
  apprentice; after that it joins today's road at *Incorporating* (someone who chooses a corporation
  when opening the shop is pointed there). 16 steps and 61 *done when* lines, each cited, and every
  number a line states is in that line's own quotes. Official fees appear only where a page states
  them (the $150 apprenticeship application, the $450 and $150 Trades Qualifier applications, the
  $160.00 practical exam, the $50 rewrite after a failed exam, the $150.00 Blue Seal application, and
  the business number at no cost); everything else is a named line the person prices (tools, shop
  space deposit, insurance, vehicle, first materials, software, money to live on while starting).
  Alberta's registry fees stay named lines: the catalogue that holds them stops tools with a human
  check. Every source is a tool check made on 2026-10-12 (195 quotes on 28 pages, found word for word
  on their live pages); none is recorded as read, so every card will say "Checked by a tool" in amber.
  *Pick a future* lists it (see the front-door entry). New checks: an official fee checked only by a tool must quote its own
  amount, and not as one end of a range; a fee that applies only sometimes (the $50 rewrite) carries
  its condition in a typed `onlyIf`, so a total can leave it out, and a label saying "only if" without
  one is refused; a road none of whose sources has been read carries no read date; and a road's join
  must name a real road and column.
- **A road type any future can use** ([14a]) — a business or a career can now be written as a *road*:
  columns of steps, each cited, with the steps each one leads to, forks between two steps, *done when*
  lines, skill items, and cost lines of three kinds (an official fee with its source and the day it was
  read, the person's own agreed quote, or a named line not priced yet, which never counts as $0)
  ([`lib/engines/roads/v2026/`](lib/engines/roads/v2026/), [docs/engines/roads.md](docs/engines/roads.md)).
  Checks refuse a road with an uncited step or line, a source read on a day that hasn't come yet, an
  official link that isn't an https page, a repeated id, a step in no column, an arrow or fork to a step
  that isn't there, or a fee that isn't a whole number of cents, and the list of shipped ids (down to
  each *done when* line, cost line and skill item) can't shrink. A quote that isn't a whole,
  non-negative number of cents shows as not priced, never as a number. Today's ten-step map is the first road, *Starting any business in Alberta (tax and
  structure)*, with the same steps, ids, sources and toggles, and the map now draws whatever road it is
  given. Nothing on the map looks or behaves differently: a test compares the map's HTML with what it
  drew before, in six saved states, and a browser test checks its columns, cards, toggles and arrows.
- **Storage for what you tell the future cockpit** ([14a]) — the data file can now keep your mark on each
  skill (have, learning, not yet; kept once for you, so it carries across every road), your progress on
  each step of a future's road (doing, done, not for me, the *done when* lines you ticked, and when you
  changed it), the road a future is drawn on, the ending you picked at a fork and your own month and
  year, your answer to "where do you want to be" as one of your dated statements, the yearly income you
  want (kept once for you, agreed like a figure), and two new kinds of figure, each one day's amount and
  never negative: savings you'd put toward starting, and your own number for a named start-up cost line
  with where it came from (a quote, a link, a receipt or your guess). Everything is kept against the
  road's permanent ids, so rewriting a screen or moving a step never loses your progress. No screen
  writes any of it yet: the cockpit's screens come next ([`lib/futures/`](lib/futures/),
  [docs/architecture/future-cockpit.md § 7](docs/architecture/future-cockpit.md)). *What DotAmi knows
  about you* counts the three new tables, and Delete gains **Your skill marks** and **The yearly income
  you said you want**; step progress goes with your ideas. The migration only adds columns and tables,
  and a test checks a row in every table survives it. Each answer kept on a future has its date; on
  today's Alberta road a step's status stays with the map, so one step can't say two things; agreeing
  to a new number for the same cost line (or a new savings number) takes back the old one; and the same
  skill of your own typed with other capital letters is one mark.
- **Places stored as international codes** ([14a]) — the data file now writes each idea's province as
  its code (`CA-AB` for Alberta), the maintainer's decision of 2026-10-11. A second hand-written
  migration rewrites the ideas already saved with one `UPDATE`, and a test checks every other value of
  every row survives it; screens, exports and replies still say `AB`, and the catalogs' own keys move
  later ([`lib/places/codes.ts`](lib/places/codes.ts)).
- **Road evaluation and receipts** — one pure function turns a road and everything you told DotAmi
  (your idea's answers and the map's picks, the ending you picked, your skill marks, your progress, the
  numbers you agreed to, your own month, and a what-if) into each step's state — applies, check first,
  or not on your path — with the reason in your own answers, and the four gauges as counts and sums:
  steps done, skills by your mark (unmarked ones counted on their own), official fees plus your own
  numbers with the lines not priced yet counted rather than added as $0, your savings minus those only
  when both exist, and months to your own date only when you set one. On today's Alberta road the colours
  are the map's, and each names the answers it depends on, found by running the rules again with each
  answer changed. A second function compares two results and writes one line per change: *"Because you
  told us you have “Read drawings”, 1 step now has every skill it lists marked have."* Every line is built
  from catalog words, your values and counts, never by a model; a test fails on *enough*, *ready*,
  *best*, *should*, *recommended* or a step that "needs nothing more". Answers you took back are counted
  as taken back, and a default you haven't set (a map pick you haven't clicked, an unanswered question)
  is worded as a default, never as something you told us. Road 0's steps carry no status of yours: the
  map's done, active and set-aside lists are worked out from its toggles, not set by you. A what-if
  relights the rules for one run, is never kept as a figure, and the rules and tax cards it lights call
  it your what-if, never your target. No screen shows it yet; nothing new is kept or sent ([`lib/roads/`](lib/roads/),
  [docs/architecture/future-cockpit.md § 6](docs/architecture/future-cockpit.md)). The map's hover
  arrows now walk the road through the same code, and draw exactly as before.
- **The cockpit screen, part 1** ([14a]) — the cockpit for a saved idea now shows, from one run of road
  evaluation: a **goal bar** with the sentence you typed for the idea, word for word with its day, your
  yearly target only if you agreed to one (labelled yours), the future's name (or, on a road not written
  for the idea's province, which map is drawn), and four **gauges** as counts and sums (steps marked done
  and the next step; skills by your mark; official fees and your own numbers, each with its count of lines
  and never a $0 for a part with none, lines not priced yet, your savings and, only when both exist, the
  plain difference; months to your own date, only when you set one); a second press on a gauge closes what
  it opened; **overlay switches** over the map (Road always on; Skills puts *needs 3 · you have 2* on each
  step, Money its priced sum and lines not priced, Rules & tax shows or hides the cards, counting only the
  ones drawn); a step you mark *not for me* reads *set aside by you*, not *doesn't apply as answered*; a
  **step panel** in place of node detail that keeps all of it and adds why the step has its colour, the
  fork's toggle, **Doing / Done / Not for me**, the *done when* checklist, the skills it needs with **Have
  / Learning / Not yet / I don't know** and their sources, its costs in three kinds with **Add your
  quote** through the agree prompt, and the step's official pages; the **lists behind the gauges** (the
  road's skills and your own, with **Add a skill** and **Remove**; every cost line with its source and
  **Add your savings**; your month and year); and **Next on your road**, the next three steps in road
  order, read the way each card's chip reads (never one the map shows done or off your path), labelled
  *the order steps happen, not importance*. Every
  answer is saved as you give it and read back after a reload. Every sentence is in one words file
  ([`lib/cockpit/words.ts`](lib/cockpit/words.ts)) and every amount and month goes through the one
  formatter; a test fails on a verdict word. Three new routes answer only DotAmi's own window
  (`/api/futures/<id>/progress`, `/api/futures/<id>/date`, `/api/skill-marks`), and one reads an idea's
  kept answers back (`/api/futures/<id>`). Today's Alberta road has no *done when* lines, listed skills
  or cost lines yet, so those parts show one line saying so until its content lands
  ([docs/architecture/future-cockpit.md § 2](docs/architecture/future-cockpit.md),
  [docs/ui-spec/cockpit/](docs/ui-spec/cockpit/)).
- **The cockpit screen, part 2** ([14a]) — at the top of the left rail, **What you've told DotAmi**: every
  answer you gave (never a default you haven't set, never a what-if), with its day (or *day not kept*
  where nothing keeps one), what it unlocked (road evaluation run without it and with it, in the
  receipt's own words, from a new pure `withoutAnswer` in [`lib/roads/`](lib/roads/without-answer.ts)), and
  **Change** and **Take back**; under it, **Not told yet**: each missing answer as *question → unlocks
  what*, at most five showing, in the order DotAmi asks them, each with **I don't know**, which keeps
  nothing, and a **one-question box** for the month, savings, structure, equipment, a map pick and your
  own incorporation number. After every answer, wherever you give it, a **receipt** says what it changed
  (two runs of the rules compared, never written by a model; for an answer kept with the map, worked out
  from the idea the save read back, and *Saving your answer…* or *Not saved yet* until then), and the
  newest lines of the visit stay in **This visit** under the map (its newest line, the rest behind *n more
  this visit*). The **what-if bar** (*Try first-year sales of $___*) relights the
  rules under *Your what-if, not a forecast*, moves no money sum and is kept nowhere; **Keep** makes it
  the idea's own first-year sales, never a figure. **Compare the two endings** (from the goal bar, a fork's
  step, or a *Not told yet* ending) puts a fork's two sides on the same rows, counts and sums only, no
  score and no highlighted column, with **This is mine**, kept through a new route that answers only
  DotAmi's own window (`/api/futures/<id>/ending`). It is offered only at a fork whose own pick, not the
  rules, puts steps on or off the path (the maintainer's answer of 2026-10-13), worked out from the
  road's own steps by [`lib/cockpit/told.ts`](lib/cockpit/told.ts) `forksToCompare`: today the
  apprentice road's fork, and not today's Alberta road. There flipping a toggle does move a step between
  *check first* and *not on your path*, but the tax rules do that whichever side is picked, and both
  columns' counts come out the same; there the map's toggles pick, and no Compare button shows
  ([docs/architecture/future-cockpit.md § 2, part 2](docs/architecture/future-cockpit.md),
  [docs/ui-spec/cockpit/12–15](docs/ui-spec/cockpit/)).
- **Federal and Alberta incorporation, side by side.** The Incorporating stage's detail shows both ways
  to incorporate, each from its own official page: Corporations Canada's online fees ($200 to
  incorporate, $100 more for express service, $12 a year for the annual return, no name search report
  needed), and Alberta's Corporate Registry costs as named blanks ("no amount read": Alberta lists its
  government and service fees in its Registry agent product catalogue, which DotAmi hasn't read, and
  sends the NUANS name report to a NUANS service provider with no cost stated). Under every quote, its
  source says how it was checked: **"Checked by a tool on 2026-10-12"**, in amber, because
  `node scripts/check-quotes.mjs` found those words on each of the five pages and no person has read
  them yet (option B); nothing is totalled and DotAmi picks neither. An idea in a province with no written
  route sees the federal one under "Ways to do this · only the federal one is written for <province>
  yet" and is told the other isn't written yet
  ([`lib/engines/cfe/v2026/incorporation-routes.ts`](lib/engines/cfe/v2026/incorporation-routes.ts)).
- **Your own "I'd incorporate at $___".** Typed in the Incorporating stage's detail and labelled
  *your number*; with it, Incorporating turns green once your third-year revenue estimate reaches it,
  and its card says so with both numbers. Without it the card stays "check first" at any estimate and
  says "set your own number to see this light"; with no third-year estimate on the intake it stays
  "check first" and says so, never quoting a skipped estimate back as "$0". DotAmi has no number of its
  own for this and never fills one in. The box takes up to 9 digits, the most a save keeps. Kept with the
  idea's branch picks
  ([`lib/db/scenario-state-json.ts`](lib/db/scenario-state-json.ts)).
- **The Liability / SR&ED card says what lit it**: "Lit because your intake has the activity tag
  Software / SaaS. This card reads only those tags, not a liability or research need you stated." (or
  that none of its three tags is on the intake).
- **A "Ride-share or taxi driving" kind of work**, with a card for the platforms' reporting: on the intake
  it is its own chip, and the keyword reader marks it from words like "rideshare driver", "Lyft", "taxi
  driver" or "driving for Uber", but not from "driving for Uber Eats" (the CRA counts food delivery
  toward the general $30,000 total) or "building a rideshare app" (the rule is about drivers). With
  it, the map adds *Ride-share platforms may report drivers' information to the CRA*, quoting the CRA's
  page on the reporting rules for digital platforms ("These platform operators have to collect detailed
  information on certain sellers.", and "Rideshare and delivery services" among the activities listed).
  It says "information" and "may", as the page does
  ([`lib/engines/compliance/v2026/rules.ts`](lib/engines/compliance/v2026/rules.ts)). The two ride-share
  cards say the tag lit them; the other cards for a kind of work keep naming the province. Its rule
  type, `platform-reporting`, is new; the maintainer approved it on 2026-10-12.
- **Tests: the whole journey in one browser test, and a guard that no screen gives a verdict** ([14a];
  developers only, nothing in the app changes). `e2e/journey.spec.ts` walks the journey as a person meets
  it, on the browser tests' throwaway database: the front door, *Your destination*'s four questions with
  their receipts, *Pick a future* with both written futures, the cockpit on the apprentice road (two skills
  marked and one of the person's own, each with its receipt; one start-up line priced with the person's own
  number through the agree prompt; their month; a what-if under its "not a forecast" banner; *Compare the
  endings* and *This is mine*; the legend folded and opened again), *Your plan* and its seven sections,
  then a reload that reads back what was kept (and not the what-if, which is kept nowhere) and *Your
  futures* listing it; and the other door, *I already have an idea*, to the cockpit on road 0.
  `e2e/no-verdict.spec.ts` reads the visible text of every screen of the journey as it opens (the front
  door, the intake's three screens, *Your destination*, *Pick a future*, the cockpit on both roads with
  every card's panel opened and its sources unfolded, each gauge's list, *Compare* and *Export*, *Your plan*
  for both, *Your futures*, *What DotAmi knows about you*, *Settings*, *Your expenses* and the *Licences*
  page's own words) and fails on advice or ranking words: "you should" (and "you shouldn't"), "we
  recommend" (and "DotAmi recommends", "I recommend", "we'd recommend", "we suggest", "we advise"),
  "recommended", "our top recommendation", "best option", "best bet", "ideal for you", "the smartest
  choice", "top pick", "first choice", "#1", "No. 1", "top-rated", "most popular" and the like; a
  recommendation named as someone else's, such as the apprentice road's "alberta.ca highly recommends legal
  advice", is not one. A phrase split over two lines or blocks still counts. `e2e/journey.spec.ts` reads the
  page again after each thing a person does on the way (an answer and its receipt, both agree prompts, the
  skill marks, a priced line, the month, a what-if, *This is mine*, *Your plan* with all of it in) with the
  same check, since words a screen draws only after an action are on no screen as it opens. The words are in
  one place, `tests/helpers/verdict-words.ts`, with the only two allowances, both official sentences quoted
  from Alberta's *Register a business name* page, each with its reason, and each allowed only inside quote
  marks, as a source's quote shows: the same words written as DotAmi's own line are caught.
  `tests/verdict-words.spec.ts` checks each allowance is still a quote a tool found on that page and that no
  other quote in the catalogs needs one. A control plants "Top pick" on a real screen and the guard catches
  it. Checked by hand on 2026-10-14: a "Top pick" badge added to every card on *Your futures* passed all
  3,560 unit tests and failed this guard; and a "You should aim for these sales." line added to the what-if
  banner, with a "DotAmi recommends keeping everything." line added to *What DotAmi knows about you*, passed
  the first version of both files and failed these. The unit tests that ran DotAmi's words files past their
  own copies of the verdict words (five of them, two lists) now share the widest list from the same file.
  Not read: the third-party licence texts on `/licences` (folded under each package, word for word) and the
  glossary, which is a document, not a screen.

### Changed
- **The Red Seal application fee is priced: $150** — on *From apprentice to your own shop (Alberta)*, the
  Red Seal step's application fee was a blank because the Red Seal page gives no amount; Tradesecrets'
  *Apply Online* page lists it at $150, so it is now an official fee (checked by a tool on 2026-10-15). It
  applies only if you apply after you're certified, which is how the Red Seal page describes the
  application, so no total adds it. The road's other fee blanks now say on the card why they have no
  amount: the Trades Qualifier work-experience rewrite and panel interview (their pages give none), the
  government fee to register a name (only in Alberta's Registry Agent Product Catalogue, which tools can't
  open), the registry agent's own service fee, and the Business Name Report (provided by NUANS members).
- **A second idea no longer passes through *About you*** (issue #38) — the intake opens on *About you*
  only for a person with no saved idea yet; anyone with one starts on the screen they came for, and
  **← Back** still reaches *About you*. Decided on the server when the page is drawn, so the first screen
  never changes under you.
- **"Your ideas" is "Your futures"** — on its page, the front door's link, the cockpit's and *Your
  expenses*' back links and the desktop app's Go menu; **New idea →** is **+ Another future**, which opens
  the front door's doors. The *What DotAmi knows about you* page keeps "Your ideas" for now.
- **An idea picked on *Pick a future* keeps what it wasn't asked as "not said"** — that way in doesn't ask
  the work situation, the kind of venture, equipment or the revenue estimates, so nothing is made up: the
  rules read the work situation as unanswered, road evaluation lists none of them as told, and the
  cockpit and the export write "not said" (the cockpit's link to every idea now reads *Your futures*).
  New storage: `Venture.lookingFor` and `lookingForSetAt` (two added columns), `Venture.notSaid` (one
  added column), and the employment value `NOT_SAID`.
- **Every source says how it was checked, and never claims a person read it unless one did.** The
  maintainer decided on 2026-10-11 (option B) that a source may be checked by a tool instead of read
  by a person before it merges, as long as every card says which. A card's "verified <date>" now
  says who read the source, only when that is on record: **"Read by a person on 2026-10-10"** for
  the T2125 lines the maintainer checked; **"Read by an AI model on 2026-10-06. Not read by a person
  yet."**, in amber, for the GST/HST small-supplier page, which moved and whose new address only a
  model has read; and **"Read on <date>. Who read it wasn't recorded."** for every other source,
  because they were read in build sessions that never recorded whether a person or a model did the
  reading. A source checked only by a tool would read **"Checked by a tool on <date>: it found on the
  page the exact words this entry relies on. Not read by a person yet."**, in amber, with the words
  it found listed under it. The same words show in the map's sources, the intake's preview, the
  Delete menu's record-keeping line, the Tax year hint, the playbook export and the readout API
  (`howChecked` on each citation); one function writes them (`lib/engines/shared/citation-check.ts`)
  and a test refuses any other file reading a citation's check fields. The export's front matter
  counts the sources a person read (`sources_read_by_a_person: <n> of <total>`). A tool check is
  recorded only after the new developer script `node scripts/check-quotes.mjs --url … --quote …`
  (never shipped) found every quote on the live page as whole words, inside one block of the page
  and outside text the page hides; run with no arguments it checks every recorded one again. The
  integrity test now fails on a citation with neither kind of check, a read or tool check dated
  after today, a tool check with no quote or a quote under three words, or a tax-line year's form
  that no person is recorded as having read ([docs/engines/citations.md](docs/engines/citations.md)).
- **Your own status on a step of today's Alberta road is kept with your step progress** ([14a]). The map's
  *active, done, set aside* lists are worked out from its toggles on every load, so they never held a
  status you set; the cockpit's **Doing / Done / Not for me** is now kept with the rest of your step
  progress on every road, the map's chip shows it where you set one, and road evaluation counts it. The
  toggles and their lists are unchanged.
- **A road step names its own rules and tax cards** (`engineHints`), so any road can name the cards that
  belong on its steps. Today's map's cards moved there unchanged from `lib/brain/node-items.ts`, which now
  reads them from the road.
- **The GST/HST cards quote the Canada Revenue Agency's two tests, word for word** ("You exceed the
  $30,000 threshold in a single calendar quarter." and "You exceed the $30,000 threshold over the
  previous four (or fewer) consecutive calendar quarters (but not in a single calendar quarter)."), each
  with what the page says follows and from when. The old paraphrase dropped "(or fewer)". The words are
  checked by a tool, not read by a person (option B): the CRA page's source line, on both GST/HST stages,
  the compliance card and the sole proprietor + GST/HST rung, now says **"Checked by a tool on
  2026-10-12"** in amber, where the compliance card said "Read by an AI model on 2026-10-06". The page
  puts a footnote number after "threshold" in both tests, so the tool check holds the words on each side
  of it; the card shows the sentences without the footnote numbers. The "$30K" shorthand is gone from the map and the intake: the GST timing toggle's
  "Wait for $30K" now reads **When the CRA's tests say**.
- **The map no longer invents a point to incorporate.** The stage "Incorporation at $80K net" is now
  **Incorporating**. Its $80,000 had no source (the catalog called it a heuristic) and was compared with
  the third-year *sales* estimate although it was written as *net* income. DotAmi doesn't pick a point
  to incorporate; the person does, and the card says so: "DotAmi doesn't pick a point to incorporate.
  You do, with your accountant or lawyer." It is amber (check first) while it is the selected option
  (the person's pick, or the default until they click) and grey when the other option is selected,
  whatever their estimates. Its detail keeps only cited facts
  (the CRA's corporation page, the T2 guide's $500,000 business limit). The Incorporation timing toggle
  reads **When you decide** / **Liability / SR&ED**; Retained earnings planning lights only for an idea
  the person said is a corporation. The node's id is unchanged, so saved ideas keep their picks. A test
  now fails on any dollar figure on the map that isn't one a cited page sets
  ([`tests/engine-integrity.spec.ts`](tests/engine-integrity.spec.ts); docs/engines/cfe.md).
- **Stage cards say their colour in words** to a screen reader ("applies as answered", "check first",
  "doesn't apply as answered"), so the colour is never the only way to tell; the map's legend now
  names grey too.

### Fixed
- **With a what-if on, the map's legend no longer slides under the what-if bar** (found by the new journey
  browser test in CI) — in the cockpit, once a what-if was on (its banner, receipt, *Keep* and *Clear*),
  the road's own area shrank to 20 px at 1280x720 and the legend under it was drawn partly under the
  what-if bar; with *Compare the two endings* open beside the road at 1024x768 the whole legend was
  under it, so **Fold the legend** could not be clicked. From 768 px the road's area now keeps at least
  12rem (192 px) of height, the legend always ends where the what-if bar starts, and the column holding
  the road, the legend, the what-if bar and *Next on your road* scrolls down when they are taller than the
  window. Folding still gives the road its room (every region folded at 1280x720 is unchanged), and a phone
  is unchanged. `e2e/cockpit-fit.spec.ts` checks it at 1280x720, 1366x768 and 1024x768 with a what-if on
  and Compare open, and at 768x1024 and 375x812 with a what-if on: the legend's bottom is not under the
  bar, the road's area keeps its height, every control in the legend, the bar and *Next on your road* is
  what a click lands on once scrolled to, and a real click folds the legend; on the old layout both tests
  fail (the legend's bottom 68 px under the bar's top at 1280x720; the road's area 53 px tall at 768x1024).
- **No more doubled full stop under a fee that applies only sometimes** (flagged in PR #165) — the
  apprentice road's rewrite fee showed *"Only if: You failed an exam and choose to rewrite it.. Not added
  to any total."* in its step panel and in the Start-up money list. The words now add a full stop only
  when the condition doesn't already end its sentence, so both read *"…rewrite it. Not added to any
  total."*; *Your plan* uses the same words and no longer trims the condition itself.
- **A sign painter's map no longer shows a research tax credit step as ahead** (issue #40) — in the
  cockpit, *SR&ED deepening* (Tier 4) on an idea whose kinds of work include none of Software / SaaS,
  Manufacturing and AI / ML / R&D is drawn dashed with the chip **not on your path** instead of **ahead**,
  and says why on the card and in the step panel: *"None of the kinds of work on this idea is Software /
  SaaS, Manufacturing or AI / ML / R&D, and this step is on your path only with one of them."* (or, on an
  idea with no kinds of work at all, *"This idea has no kinds of work on it, …"*). It says what is on the
  idea, never what you did or didn't tell DotAmi: a kind of work you typed in your own words, such as
  "Research and development", isn't one the rules read, but you did tell DotAmi. Its step panel used to
  say *"no single answer of yours changes that"*: true for a sole proprietorship, which needs two answers
  (a corporation and one of those kinds of work), but not for an idea already set as a corporation, where
  one of those kinds of work alone would change it. It is still drawn
  and still opens, with every *done when* line and source; it is not hidden, since the map doesn't
  pre-filter paths (whether to hide it is a question for the maintainer, docs/architecture/future-cockpit.md
  § 13). With one of those kinds of work it is as before. The rule is the road's own, in its catalog
  (`onlyForKindsOfWork` on the step, docs/engines/roads.md rule 12), with the same three kinds of work the
  rules already read for that step, and a test holds the two lists equal. No id changed.
- **The told list names *Your futures*.** Its *"each figure's day is on Your ideas"* and *"Take these back
  with the idea's figures on Your ideas."* now name the screen by its name since 2026-10-12, *Your
  futures* (`lib/cockpit/words.ts`; the cockpit's list and Your plan pick a row's day through one
  function, `lib/cockpit/told.ts` `toldDay`).
- **Sources that led to "Page not found" now lead to the page where that rule is today.** A recount on
  2026-10-13 opened every government page DotAmi cites (104 addresses, twice): 20 answered "page not
  found", mostly because the CRA moved its business-expense, SR&ED and corporation pages. 23 sources on
  19 of those addresses now link the page where the same government keeps that content, and each says
  *Checked by a tool on 2026-10-13* with the words found there, until a person reads it (the old read
  date was for the old page, so it no longer shows). Three sources are left as they were for the
  maintainer: the Alberta Investor Tax Credit page (it answers page not found; news reports say the
  program ended in 2019, not checked against an official page) and the two sources of *Retained earnings
  planning* (`tests/moved-government-pages.spec.ts`).
- **The update message comes sooner after the app opens** ([7d]; the maintainer, 2026-10-08 and
  2026-10-13) — the installed app asked GitHub for a newer version only after its server had started and
  the whole first page had loaded. It now asks as soon as its log is open, alongside the rest of the
  start (`desktop/main.mjs`, `desktop/update-check.mjs`), and *"DotAmi <version> is available,
  downloading now"* shows the moment the main window is on the screen if the answer came first. Never over
  *Preparing DotAmi…* or the *Lock your data file with a key?* question: every update message waits for
  the main window, and a download that finished meanwhile goes straight to *Restart and update* /
  *Later*. Installing is still only that click; drafts stay invisible; the download is still checked
  against the release's SHA-512; a failed check is still one log line with the error's name and code;
  Help → Check for updates and a copy run from source are unchanged. The running version decides when
  the message shows, so this is first seen when a copy with this change finds the version after it.
- **What you've told DotAmi says only what you said, and what was saved stays saved.** Every idea made on
  the intake read as *"you told us you're not buying equipment, a vehicle or tools"*: the intake's chip
  starts off, and off was saved as your no. Off is now *not answered* (the rules still read it as no, and
  say so); a No you give in the one-question box is kept as yours, and Take back removes it for good. A
  pick of the map's default side (in the box, or on the map's toggle) said *Saved* and was gone after a
  reload, because the map kept your clicks for the tab only; the forks you picked are now kept with the
  map's answers, so it reads as your pick after a reload (and the export no longer calls it a default).
  Compare is worked out without the what-if and says when no row differs; a ticked *done when* line no longer borrows the step's last-change day; the rail says *not
  given* for no sales target, never $0; the left list's receipt takes the focus where the row you used
  was; and every *Change*, *Take back*, *Answer*, *I don't know* and *This is mine* names its row for a
  screen reader ([docs/architecture/future-cockpit.md § 2](docs/architecture/future-cockpit.md),
  [`lib/db/scenario-state-json.ts`](lib/db/scenario-state-json.ts)).
- **About you and the map's "In your words" no longer say "Vault: No external statement source
  configured."** ([#6](https://github.com/Dot-Ami/dotami/issues/6)). Every copy showed the line, about a
  feature nobody has set up, in a word that meant nothing to a stranger. The screen now says nothing
  about it; the route still reports it for any program that reads it
  ([`components/shared/person-statements.tsx`](components/shared/person-statements.tsx); a browser test
  in [`e2e/app.spec.ts`](e2e/app.spec.ts)).
- **"Show the words" draws a provision as the Act lays it out** ([#9](https://github.com/Dot-Ami/dotami/issues/9)).
  The law store sends a provision as one string with no space between a paragraph and the next label,
  so ITA 18(12)'s paragraphs (a), (b), (c) and subparagraphs (i), (ii) ran together as one block. Each
  subsection, paragraph and subparagraph now gets a line of its own, indented by level, and each
  marginal note (*Capital outlay or loss*) a small italic line above the paragraph it names; a
  section's heading (*Limitation re cost of leasing passenger vehicle*) gets one too, but only where
  the store glued the section's number to it, so the law's own words, such as Class 50's definition
  or a formula's *D is the amount of interest…*, stay ordinary text. No word changes: a reference
  inside a sentence stays put, even one glued to the next word (*subparagraph (a)(i) or (ii)*,
  *subparagraph (c)(ii)exceeds* in ITA 248(1), *clauses A to (C)to be used* in ITA 37(1)), and the lines
  put back together are the store's text, character for character
  ([`lib/law/provision-lines.ts`](lib/law/provision-lines.ts);
  [`tests/provision-lines.spec.ts`](tests/provision-lines.spec.ts), on the store's own text for ITA
  18(12), ITA 18(1) (a)–(l), ITA 248(1), ITA 37(1), ITA 67, ITA 67.3, Reg. 1100(2)(c.3) and Reg. Sch. II
  Class 50, read 2026-10-12).
- **A federal rule says it is shown because it is federal** ([#36](https://github.com/Dot-Ami/dotami/issues/36)).
  Every compliance card said "Shown because you selected <province>.", so an Alberta idea read
  "because you selected Alberta" on the GST/HST small-supplier rule, which is federal, and an idea with
  no province yet read "because you selected your province". A rule whose places include Canada as a
  whole now says "Shown because it is a federal rule, the same in every province and territory.";
  provincial rules still name the province, and the ride-share cards still name the tag that lit them
  ([`lib/brain/evaluate.ts`](lib/brain/evaluate.ts); [`tests/brain-evaluate.spec.ts`](tests/brain-evaluate.spec.ts)).
  The grant cards had the same fault: SR&ED, NRC IRAP and the CSBFP read "Shown because Alberta and
  your … activity match this program." (or "because your province and …" with no province yet). An
  eligible federal program now says "Shown because it is a federal program, offered in every province
  and territory, and your … activity matches it."; provincial programs still name the province, and a
  program that needs a corporation keeps its own line (maintainer's answer, 2026-10-13).
- **A screen reader names the intake's province and employment dropdowns.** Their names ("Province /
  territory", "Current employment") were plain text tied to nothing, so the dropdowns had no name;
  they are now labels tied to their fields, and so is "Name it — optional" for the name box; the
  "add your own" kind-of-work box and the box "Other…" opens, named only by their placeholders, now
  have names of their own
  ([`components/discovery/intake-page.tsx`](components/discovery/intake-page.tsx) `FieldGroup`; the
  browser test finds both dropdowns by their names).
- **The desktop app's log no longer keeps whole error messages from a failed update check, backup or
  restore.** Four lines in [`desktop/main.mjs`](desktop/main.mjs) wrote the whole error, whose message
  can name the file you chose and folders on the computer; they now write its name and code
  (`describeError`), as the rest of the log does, and the update checker's own error reports, warnings
  and progress lines that report a failure, which can carry an error's message, each leave one fixed
  line (`updaterLogger`, [`desktop/log.mjs`](desktop/log.mjs)); its other progress lines are kept as
  given, and one of them names the folder an update downloads to. The failed database update keeps its words, on purpose, as before.
  [`tests/error-logging.spec.ts`](tests/error-logging.spec.ts) now reads `desktop/` too, writes to
  the log file included ([`docs/privacy-log.md`](docs/privacy-log.md)).
- **Ride-share and taxi drivers see the GST/HST rule that applies to them: register from the first paid
  ride.** DotAmi had no driver kind of work and only the general $30,000 rule, so a driver expecting less
  than $30,000 was told on a green card that most businesses "need not register yet". The CRA says the
  $30,000 small-supplier line doesn't apply to commercial ride-sharing or a taxi business (Excise Tax Act
  s.240(1.1)). A new card, *GST/HST for ride-share and taxi driving: from the first paid ride*, quotes
  the CRA ("You must register for a GST/HST account the moment you start earning money from commercial
  ridesharing services."); Mandatory GST registration applies whatever the estimate, saying which tag
  lit it; the small-supplier card is "check first" and says what the line still decides (the person's
  other sales). Ideas without the tag are unchanged
  ([`tests/rideshare-gst.spec.ts`](tests/rideshare-gst.spec.ts); docs/engines/compliance.md). How
  its sources were checked (option B): the CRA's page on the reporting rules for digital platforms
  says "Read by a person on 2026-10-11" (the maintainer read it); the sharing-economy page, the taxi
  and ride-sharing page, GI-196 and the Excise Tax Act's s.240 and s.123 each say "Checked by a tool on
  2026-10-12" in amber, with the words the tool found listed under it.
- **No "getting close" warning of DotAmi's own.** A first-year estimate (or a complete year of agreed
  figures) at 70% of the GST/HST line, about $21,000, turned the GST/HST card amber and called it
  "approaching" the line. No cited page sets 70%. A GST/HST card now changes only when one of the CRA's
  tests is met; under it, a card read from your confirmed figures says "not over $30,000", and a card
  read from an estimate only says why it is shown ("Shown because it is a federal rule, the same in
  every province and territory.", since #36 below). Under the line the card no longer tells
  you flatly that you are a small supplier: most businesses are, and the CRA's page lists exceptions.
- **A stage card says "default" until you click its toggle** ([#5](https://github.com/Dot-Ami/dotami/issues/5)).
  The GST/HST and Incorporating cards said "your pick" on a default the person never chose, under a
  toggle saying "default, not your pick yet". Now the chip reads **default** until that toggle is clicked;
  a saved idea whose pick isn't the default keeps **your pick** after a reload; the "Service vs.
  productize" fork on every map reads **open choice**. The playbook export writes "(default, not picked
  yet)" beside an untouched default, and the readout API gives each stage's chip. The cockpit's step
  panel and road evaluation's list of your answers use the same test, and road evaluation counts your own
  "I'd incorporate at $___" as one of your answers when you typed one.
- **The map's colours follow your own picks.** The cockpit ran the rules on the default GST and
  incorporation picks, so flipping **GST timing** or **Incorporation timing** moved the chips but not the
  card colours. It now runs them on the idea's own picks, through one function the readout API uses too
  ([`lib/scenarios/evaluate-scenario.ts`](lib/scenarios/evaluate-scenario.ts)); a test refuses any other
  way of colouring a saved idea's map.
- **The sentence you type on the front door is kept.** It, and the intake's goal chips, lived only in the
  browser tab and were lost when it closed. When the map first opens, the sentence is saved with the idea,
  word for word and dated the day you typed it, as one of your statements, and the goal chips as they stood
  on the intake go on the idea; the idea's card shows both under "In your words" ("Goals marked on the
  intake", since some chips can be marked from the sentence and confirmed there). The sentence is saved
  once: going back through the intake from the map makes a new idea without a second copy, and a sentence
  deleted with "Your statements" isn't written back from the same tab. About you and the map's rail list it
  as "typed for your idea “…”". It is listed and deleted with "Your statements" on What DotAmi knows about
  you; deleting the idea keeps it, tied to no idea. The front door's box takes up to 2,000 characters, the
  most a statement holds, and says so when it is full. One hand-written migration adds the two columns
  (`prisma/migrations/20261011120000_first_words`).
- **Words typed on the front page before it has finished loading are kept.** The page arrives already
  drawn, so on a slow computer its box can be typed into before the page's scripts have run. Those words
  were never heard: **Map it** stayed greyed out, and the box was emptied a moment later. The page now
  takes whatever is in the box when it finishes loading
  ([`components/discovery/landing-page.tsx`](components/discovery/landing-page.tsx)); a browser test holds
  the page's scripts back while it types. The same race made the desktop test fail on CI three times in
  about 15 hours on 10-11 October; that test now waits for the page to finish loading before it types.
  A side effect people will see: words the browser puts back in the box when you press Back (after
  leaving the front page with a full page load) now stay, and **Map it** works with them; before, they
  showed for a moment and were emptied.

### Security
- **The desktop app moves to Electron 44.7.0** (from 44.5.1, which 0.3.0 shipped). 44.7.0, released
  2026-10-07, carries 55 fixes Electron copied from Chrome's engine and the parts it is built from
  (ANGLE, Chromium, Dawn, fontconfig, Skia, V8 and WebRTC): 47 in
  [electron/electron#54666](https://github.com/electron/electron/pull/54666) and 8 in
  [#54657](https://github.com/electron/electron/pull/54657): one of them, by its title, a fix for memory
  used after being freed, and a few more for objects that could be used after they went away.
  Electron's release notes call them "backported fixes", not security fixes. The Chromium version
  number (152.0.7977.130) and Node (24.21.0) stay the same. Read in the
  [44.6.0](https://github.com/electron/electron/releases/tag/v44.6.0) and
  [44.7.0](https://github.com/electron/electron/releases/tag/v44.7.0) notes on 2026-10-11: the change
  to the built-in `autoUpdater` is for Macs, and DotAmi updates through electron-updater; the
  `net.fetch` fix is for a call DotAmi doesn't make; `protocol.registerSource` is new and unused. One
  change does reach DotAmi, below. The installed app gets all of this with the next release
  (`package.json`, `package-lock.json`).
- **In the desktop app, "today" follows British Columbia's permanent UTC-7 from November 2026.**
  Electron 44.6.0 updated its time-zone data to tzdata 2026d, "including British Columbia's move to
  permanent UTC-7" ([electron/electron#54623](https://github.com/electron/electron/pull/54623), 44.6.0
  release notes, read 2026-10-11). DotAmi works out the person's own day (`lib/figures/age.ts`
  `localDay`) in the desktop app's server, which is started with `utilityProcess.fork`
  (`desktop/main.mjs`), and in its window, and both run on Electron's own copy of that data. That day
  is the line for refusing an expense or figure dated after today, and the day shown for one agreed to
  or retracted. On a computer set to Vancouver time,
  from 2026-11-01 that day now turns over at midnight UTC-7, one hour earlier than on 44.5.1, which
  still moved the clocks back to UTC-8. Measured 2026-10-11 by formatting 2026-11-02 07:30 UTC in
  `America/Vancouver`: 44.5.1 (tzdata 2025c) gave 2026-11-01, 11:30 p.m. GMT-8; 44.7.0 (tzdata 2026d)
  gives 2026-11-02, 12:30 a.m. GMT-7. A desktop test checks it (`e2e-desktop/desktop.spec.ts`, "the
  person's day follows the time-zone data Electron ships"). Copies run from source with `npm run dev`
  use the system Node's time-zone data, as before.

### Documented
- **Two designs, written before any code, each waiting on the maintainer's calls** (2026-10-15).
  [docs/architecture/other-ways-to-build.md](docs/architecture/other-ways-to-build.md) ([14f]): each
  start-up cost line offered as already have it, buy, rent or lease side by side, each with the person's
  own number and the CRA's treatment of that way, the cited rules the person's picks bring into view, and
  a *Where to ask* list for tax and legal help; nine calls.
  [docs/architecture/competitive-landscape.md](docs/architecture/competitive-landscape.md) ([14g]):
  Statistics Canada's count of businesses by area and industry (June 2026), a dated list of public
  places to look, a plain line that ordinary ad spend isn't published in Canada, and the person's own
  list of businesses they're watching; ten calls. Nothing DotAmi keeps, sends, ships or asks changes.
- **Both designs revised after the maintainer's answers, and two more written** (2026-10-15).
  other-ways-to-build.md: call 1 answered (C). competitive-landscape.md: calls 1 (A) and 3 (B for v1)
  answered; call 2 reworked as separate picks (the person's own list, look-ups on the person's own account,
  a list from open data), with what each outside tool's own terms allow.
  [docs/architecture/lens-comparisons.md](docs/architecture/lens-comparisons.md) ([14h]): the Lens and a
  *Sort by* control order the person's own options by one measure they name, every number from DotAmi's
  code; four calls. [docs/architecture/research-kit.md](docs/architecture/research-kit.md) ([14i]): one
  source registry, import core, code keys and research-pack script so every job reuses the same data;
  nine calls (K1–K9); the maintainer's picks of 2026-10-16 are now recorded in all four designs. Nothing
  DotAmi keeps, sends, ships or asks changes.
- **No times anywhere, and where the Lens's numbers may come from** (the maintainer's answers of
  2026-10-17). research-kit.md, lens-comparisons.md and other-ways-to-build.md: no typed time fields, no
  time gauge, no durations added up or estimated, and the Lens never answers "how long" or "fastest" with a
  time; the typed-times task (S2.5.25j) is dropped. lens-comparisons.md: the Lens may state a number only
  when it comes from DotAmi, from a cost link it found (shown with the link and the day seen), or from a new
  calculator tool, and its reply check now matches each number to those sources instead of banning digits;
  a calculator task and a cost-link lookup task are added. research-kit.md also records his answer that the
  person's own list of businesses they're watching may be built now. Nothing DotAmi keeps, sends, ships or
  asks changes.
- **The update checker's install ID is on What DotAmi knows about you and in Settings** (found in the
  review of #169). The desktop app's update package, electron-updater, makes a random install ID on its
  first check, keeps it in a file of its own, `.updaterId`, in the data folder, sends it to GitHub with
  every check (the `x-user-staging-id` header) and writes it into the log once; the privacy list didn't
  say so. `/your-data` now has a row for the file (what it is, that DotAmi doesn't write or read it, that
  Delete doesn't reach it, and how to remove it: close DotAmi and delete the file, and the next check makes
  a new one; an earlier ID stays in the log, which both this row and Delete's list of what it can't reach
  say), the log's row and the update check's entry name the ID, the update check also names Help →
  Check for updates, and Settings' Privacy group says GitHub sees it
  ([`lib/privacy/inventory.ts`](lib/privacy/inventory.ts),
  [`components/settings/settings-page.tsx`](components/settings/settings-page.tsx),
  [docs/architecture/desktop-app.md § Updates](docs/architecture/desktop-app.md#updates)).
  [`tests/privacy-inventory.spec.ts`](tests/privacy-inventory.spec.ts) reads electron-updater's own
  `AppUpdater.js` and fails while a file it writes beside the data file, or a header it adds to the
  check, isn't listed. No behaviour changes; whether DotAmi needs the ID is still open.
- **The rate limiter says how it works on the person's computer.** Its comments described Vercel's
  hosted servers (warm serverless instances, a hosted store as a later upgrade); they now say the
  server runs on the person's own computer, who can reach it (only programs on the same computer for
  the desktop app and `npm run dev`; `npm start` listens on every network interface unless given
  `-H 127.0.0.1`, and the Host check stops web pages, not other machines), what the limit is for (a runaway loop in
  a script or an agent), that the counts live in memory, and that Next.js fills in the caller's address
  ([`lib/api/rate-limit.ts`](lib/api/rate-limit.ts); a check in
  [`tests/rate-limit.spec.ts`](tests/rate-limit.spec.ts)). No behaviour changes.
- **A plain-words glossary** ([13a]) — 51 entries for the short forms and terms a person meets in
  DotAmi (the GST/HST and the small supplier, input and investment tax credits, T1, T2, T2125, T5,
  CCA, SR&ED and T661, the small business deduction, CCPC, eligible dividends, GRIP, LRIP, RDTOH,
  TOSI, GAAR, B.C.'s PST; sole proprietorship, partnership, corporation, trade name, registry agent,
  NUANS, the business number, BizPaL; payroll accounts, CPP/EI, T4, TD1, WCB-Alberta; IRAP and the
  CSBFP; the apprenticeship words of *From apprentice to your own shop (Alberta)*: AIT, the Alberta
  Student Number, sponsor, period, classroom instruction, journeyperson, Trades Qualifier, Red Seal,
  Blue Seal, RAP, CTS; NOC and OaSIS; and MCP), each in one or two sentences, no advice, linked to its
  official page, *checked by a tool on 2026-10-12*: the quote checker found the listed words on every
  one of its 53 pages (`docs/glossary.md`). The short forms on screen it doesn't explain yet (Holdco,
  ITA, ISED and others) are listed at its end. Linked from the README and CONTRIBUTING. No app code
  changes; `tests/glossary.spec.ts` keeps this entry count true and fails when one of the short forms
  a review found on screen (TD1, T4, T5, RDTOH, GRIP, LRIP, Holdco, Opco, eligible dividend) has
  neither an entry nor a line in that list.
- **The design for the future cockpit, and the maintainer's six decisions of 2026-10-11** ([14a]) —
  a person starts from where they want to be (a business or a career), picks one future to look
  inside, and sees its whole road at once: steps, the skills they need, official fees and the cost
  lines they price themselves; the cockpit becomes the one screen where they plan it and do it. The
  journey screen by screen, the cockpit's regions, overlays and interactions, what DotAmi asks and
  why, receipts that show what each answer changed, where the data comes from, the road data model
  and storage, how each of the repo's rules is met, six fixes from the final check (the uncited
  $80,000 incorporation trigger comes off the map; federal and Alberta incorporation side by side;
  the CRA's exact GST/HST test; a model never writes into the person's own words; the job for a
  skills list is always the person's pick; every *done when* line cited), and the four phases. No
  code changes (`docs/architecture/future-cockpit.md`).
- **A new kind of source: the government's skills list for a job** — OaSIS (Employment and Social
  Development Canada, Open Government Licence – Canada), allowed only through the person's own pick
  of job, cited by dataset version and record date, its licence line kept with it (`CONTRIBUTING.md`).
- **The task list** gains the future cockpit's four phases with phase 1's tasks, and three later
  stories: real examples of how people started, your own test results, and DotAmi getting better
  over time (`docs/task-list.md` § 14–17).
- **Older pages corrected in place, each with a dated note**: the roadmap's "In-app AI is off by
  design" (out of date since the Lens came back on 2026-09-27) and pointers from §1–§3 to the new
  design (`docs/roadmap.md`); the cockpit page's wrong back-link lines and the retired Track tab
  (`docs/ui-spec/cockpit/_index.md`, `docs/ui-spec/cockpit/01-header.md`).
- **Careers are now in scope for new content**, not only small businesses: the relevance rule for a
  new node, the *New node* issue template and the people DotAmi is for say "starting a business, or
  working toward a career or a business of their own" (`CONTRIBUTING.md`,
  `.github/ISSUE_TEMPLATE/new-node.md`, `docs/architecture/use-cases.md`).
- **The public pages catch up with what shipped.** The README no longer calls the desktop app "not
  yet released": it links the installer on the
  [latest release](https://github.com/Dot-Ami/dotami/releases/latest), says it isn't code-signed yet,
  and says the future cockpit is being built (`README.md`). The government skills list is cited as
  *OaSIS 2025 Version 1.0*, which has a Knowledge file, instead of the 2022 version, which doesn't;
  which files the import uses is still open (`docs/architecture/future-cockpit.md`, `CONTRIBUTING.md`).
  The task list ticks what is done: the incorporation fixes of #142, a setting that survives a restart,
  the figures' ages, the data file's encryption (released in 0.3.0), the 0.2.1 and 0.3.0 releases and
  the `source-map-js` update; it lists the cockpit's plan once, under [14a], with [10f] pointing there,
  and says the privacy policy and terms are still owed after the first installer (`docs/task-list.md`).
  CONTRIBUTING's "what we need" points to the task list, and the receipts design no longer lists
  encrypting the data file as open (`CONTRIBUTING.md`, `docs/architecture/expense-records.md`). The
  receipts design and the figures privacy review now say every new backup needs a passphrase since
  0.3.0 (`docs/architecture/expense-records.md`, `docs/architecture/figures-privacy-review.md`), and
  the settings edge cases say the warning before turning off locking is desktop-tested
  (`docs/architecture/settings-and-edge-cases.md`).
- **A source's date says who looked at it.** Following the maintainer's decision of 2026-10-11, a
  source is either *read by a person on* a date or *checked by a tool on* a date (a tool fetched the
  live page and the quoted words were found on it). The OaSIS 2025 record and the CRA's *When to
  register for and start charging the GST/HST* page were fetched by a tool, so their dates now say
  *checked by a tool on 2026-10-11* instead of *read 2026-10-11*
  (`docs/architecture/future-cockpit.md`).

## [0.3.0] — 2026-10-10

Your data file can be locked to your Windows account (asked first, can be turned off), backups take
a passphrase, and a lost key offers Restore from a backup or Start fresh. Receipts (iPhone photos too)
are kept encrypted; DotAmi restarts after a new key, set-aside receipts can come back, Delete clears
them. Also: Your expenses, the four T2125 totals, a reader for last year's return PDF, GnuCash files.

### Added
- **A new data folder is asked first, and locking the data file can be turned off** ([8i], the
  maintainer's decision of 2026-10-10) — a brand-new install now gets the same window as an existing
  file, with the same four buttons: **Encrypt now** locks the file from its first byte as before, **Not
  now** keeps it unencrypted and asks again at the next start, and **Never…** keeps it unencrypted after
  a second warning, with the Settings switch unticked. **Back up first…** is shown turned off there, with
  a line saying there's no data file yet to back up. In Settings, **Encrypt the data file** can now be
  unticked while the file is encrypted: a warning says what that exposes and that backups stay locked
  with their passphrase either way; then the next start decrypts the data file and its safety copies,
  in steps a crash can't lose data in, and deletes the key once nothing is locked with it. Only the data
  file: receipt files keep their own encryption. A small note records the turn-off, so a key is never
  deleted on a guess (a data file moved out of the folder keeps its key); a data file that fails its check
  stays encrypted and DotAmi starts as before; a decrypted copy another program blocks is wiped at once;
  and a safety copy deleted from the Delete menu part-way no longer stops DotAmi from starting.
- **Bring set-aside receipts back** ([8i]) — receipts that *Start a new key* moved into the backups folder
  can now come back inside DotAmi, once Windows can open their old key on your account again (your old
  Windows profile came back, or the old `receipts.key` turned up). Settings → Data and backups and *What
  DotAmi knows about you* list each folder of set-aside receipts and say whether their old key opens; when
  it does, **Bring these receipts back** (asked once) checks each receipt against its expense record, locks
  it again with the key DotAmi uses now, puts it back in the receipts folder, and only then removes it from
  the set-aside folder. Receipts you added since aren't touched. A receipt whose record was deleted since,
  or that changed, stays where it is and is named. Desktop app only: a copy run from source says it can't.
  Receipt folders set aside by a restore or by *Start fresh* aren't offered (their records aren't in the
  data file any more). The button is offered only for receipts that could really come back: each folder's
  line says why the others can't (their record is gone, they are already back, they changed, another
  program has them open, or their old key can't be opened), and when a folder has no `receipts.key` of its
  own it says to put a found one there. A folder an earlier Delete is still clearing is never offered.
  One receipt that fails never stops the others, and the answer always says what really moved.
  A receipt whose only copy was an unfinished add when it was set aside comes back too. A folder whose key
  file is in the next set-aside folder (a move cut short) says so, instead of pointing to the Recycle Bin.
  "Already back" is said only when the copy in the receipts folder really opens; a different file there is
  named, with what to do. A receipt put back but not checked (another program held it) is said as such,
  not as "couldn't be written". A leftover from an earlier try no longer blocks the button.
- **DotAmi restarts by itself after *Start a new key*** ([8i]) — once the locked receipts are moved
  aside, the page says where they went and "DotAmi will restart now to start the new key…", and the
  desktop app closes and opens again by itself, making the new key on the way up. You no longer have
  to close it and open it again. If the restart doesn't happen, nothing is lost: the files were already
  moved, the page says to close DotAmi and open it again, and the next start makes the key. A copy run
  from source doesn't restart by itself, and says so.
- **Delete can clear the receipts DotAmi set aside** ([8i]) — the Delete menu's *Safety copies in the
  backups folder* box now also clears the receipt folders DotAmi set aside there:
  `receipts-locked-…` (from *Start a new key*) and `receipts-before-restore-…` (from a restore). The
  box counts them, and once ticked it warns, there and at both asks, that afterwards those receipts can
  never be opened, even if the old key comes back. Only the files DotAmi put in them are deleted; a
  file of yours in one stays. A folder that can't be cleared yet (another program has a file open) is
  finished by *Finish it now* or the next time the desktop app starts. *What Delete doesn't reach* no
  longer lists them; it now names the key files set aside on their own
  (`receipts-key-unreadable-….key`), which Delete still leaves. With the box unticked, the first
  "are you sure" step says the set-aside receipt folders still hold their receipt files.
- **Start fresh when the data file's key is lost** ([8i], the maintainer's decision of 2026-10-10) — the
  window that says the key can't be opened offers **Start fresh…**, asked twice, saying plainly what is
  given up (everything in the locked file that isn't in a backup, unless its key comes back). Nothing is
  deleted: the locked data file, its key file and the receipts folder go to the backups folder as they
  are, and DotAmi starts with an empty data file under a new key. It isn't offered while Windows' key
  store is only unavailable for now, it moves nothing while an encryption was part-way, and the new
  file is never created unencrypted. *What DotAmi knows about you* names what it sets aside among what
  Delete doesn't reach, and Delete's settings box says it forgets a "Never" about encrypting.
- **Every backup is locked with a passphrase** ([8i], the maintainer's decision of 2026-10-10) — a
  backup holds your data and receipts unencrypted inside it so it restores on another computer, so
  File → Back up… no longer offers to leave the passphrase out, and the backup code refuses to write
  one without it. Backups made before, with or without a passphrase, still restore.
- **Restore from a backup… when the data file's key is lost** ([8i]) — the window that says the key
  can't be opened now offers it: the locked data file and its key file are moved into the backups
  folder, never deleted (in case the key comes back), and the backup is restored under a new key.
  The locked file moves before the new key is saved, so a step that fails changes nothing; while
  Windows' key store is only unavailable for now, the window offers no restore and says to restart.
- **Your data file is encrypted in the desktop app** ([8i], the maintainer's decisions of 2026-10-10)
  — with a key only your Windows account on this computer can open, kept wrapped by Windows (the
  same protection as the receipts' key, in a file of its own, `database.key`), and its safety copies
  with it. A new data folder is encrypted from its first byte. An existing file is asked about first,
  in a window that says what it protects, what it doesn't and what a lost key costs (everything not
  in a backup), with **Back up first…**, **Encrypt now**, **Not now** (asked again at the next start)
  and **Never…** (after a second warning). Encrypting never makes a second plain copy, survives being
  stopped at any step, and overwrites the plain file with zeros before deleting it. Settings and
  *What DotAmi knows about you* say whether the file is encrypted, and Settings has an **Encrypt the
  data file** switch to turn it on after "Never". When the key can't be opened (or the key file
  opens but holds another key, or Windows' key store isn't available right now), nothing is changed
  and a window says what happened and that putting `database.key` back brings everything back. A key
  that opens is never replaced, even when the data file is missing; a data file another program holds
  stops the start with a sentence saying so, never taken for a new one; and only one file is encrypted
  at a time, so an unencrypted copy whose wipe another program held up is never forgotten.  Backups hold the data decrypted, rebuilt in memory (no plain copy on the disk), so they restore on
  another computer; a restore is written encrypted with this computer's key. An older DotAmi can't
  open an encrypted file: going back needs a backup. A copy run from source keeps the file plain and
  says so.
- **Start a new key for your receipts** ([8i]) — when the desktop app can't open the key your
  receipts are locked with (a Windows profile reset, a data folder from another account or computer,
  a deleted `receipts.key`), Settings, *What DotAmi knows about you* and the Expenses page now offer
  *Start a new key…* under the amber line, besides putting the key back, restoring a backup or
  deleting the receipts. It asks twice, saying first that the locked receipts are given up for good
  unless the old key comes back. Nothing is deleted: the locked receipt files and the old key file are
  moved into a new folder in the backups folder, and the page says where. The new key is made the next
  time DotAmi starts. Your expense records stay; a receipt that was set aside says so, and where it is,
  when you open it. Only DotAmi's own window can do this; an agent can't. It isn't offered while the
  key is only out of reach for now (Windows' key store not available at the moment): the page then
  says DotAmi tries again each time it starts. While no receipt can be added, an agreed record says so
  instead of offering *Add a receipt*.
- **"Preparing DotAmi…"** ([8i]) — the first start of a new data folder takes about ten seconds
  while Windows saves the key that protects your receipts, and nothing was on the screen. A small
  window now says what is happening, and closes as soon as DotAmi's window opens. Ordinary starts
  don't show it.
- **The four T2125 totals in "Add a figure"** ([8f]) — the list of what you can add gains business
  gross income (T2125 line 8299), business total expenses (9368), business net income before
  adjustments (9369) and business net income (9946). Choosing one asks for the tax year it is for and
  says which line of the CRA's form it goes on that year. DotAmi has read the CRA's 2025 form so far;
  for any other year it says "not read yet" instead of guessing the number, and still keeps the
  figure with its year. The tax year has to be the year the figure's period ends in, so a 2024
  total can't be filed under 2025 by a slip. Each figure remembers its tax year, and, once figures
  can be read from a return, the form and line printed on it (only a figure read from a return can
  have one). Every line is cited to the CRA's own 2025 T2125 and
  Guide T4002, checked by the maintainer on 2026-10-10 (`lib/engines/taxlines/`). Line 8299 leaves out the GST/HST you
  collected, so the GST/HST card never counts these totals; it still reads only your revenue figures.
- **Your expenses** ([8i], typed records) — a new page, *Your expenses*, reached from the ideas page
  (the link at the top, and *Expense records for this idea* on each idea's card). Type a business
  expense (the day, the amount, who you paid and what for; a category, a business share, the GST/HST
  part, the seller's address and GST/HST number if you like) and add it to a list; type as many as
  you like, then *Review* them and *Agree to all* at once. Untick any you want to leave out: they stay
  on your typed list. Nothing is kept until you agree, and closing the window forgets the typed list.
  There is no box for a bank or card number.
- **Not attached yet** — a record can be kept without an idea and attached to one later (*Attach* /
  *Move* on each record).
- **Deleting an idea keeps its expense records** (the maintainer's decision of 2026-10-08) — they
  stay in DotAmi's data file on your computer as "not attached yet", refund links included, and you
  can attach them to another idea. Before you delete, the Delete menu says how many stay, where they
  are kept and how to delete them too (tick *Your expense records*). The count includes records you
  turned down, which are kept but not listed on the Expenses page, and the warning says so.
- **Your business share** — an optional whole percent from 1 to 100 per record, kept as you typed it
  beside the full amount. DotAmi shows both; it never sets the share or works out a "deductible"
  amount from it. A share an agent or a file proposed is shown as theirs ("proposed by …"), never as
  your number.
- **Refunds and credits, your way** — keep each one as a negative amount on a record, or as a
  separate refund record linked to the purchase it came from (*Record a refund for this*). Either way
  it keeps the refund's date, the purchase, the GST/HST part and the credit note's details when you
  give them. DotAmi doesn't say how a refund is taxed.
- **Waiting for you** — records an agent or a file proposes wait on the same page until you agree
  (or turn them down), exactly as before.
- **Refunds taken off the month they were paid back** ([8c-3]) — ledger exports such as Wave's
  Account Transactions keep sales in one column (Credit) and refunds paid back to customers in
  another (Debit), and "Add from a file" only ever added up one, so a month with a refund read too
  high (the Wave practice file's August: 320.00 against a true 280.00). It now has an optional
  "Refunds / money out" column. It is never pre-filled, not even for a column named Debit or
  Refunds: you pick it. Each amount in it is taken off the month of its own row, the month the
  money went back, which may be later than the sale's; the preview says how many refunds each
  month had and what they took off, and says that a refund lowers the month it was paid back. A
  month can go below zero. The rule is the same one the bank statement totals use, kept in one
  place so the two screens can't disagree. Choosing "None" takes nothing off, as before. Nothing
  about the column is stored.
- **A "Status column" for invoice lists** ([8c-3]) — invoice lists from FreshBooks, Sage Accounting
  and Xero can include void, deleted and draft invoices, which were added up as sales. "Add from a
  file" now has an optional Status column, pre-filled only when a column is headed exactly "Status"
  or "Statut". Rows marked Void, Voided, Deleted or Draft (and, assumed for French files, Annulé,
  Supprimé or Brouillon) are left out of the totals and listed with the reason, beside the other
  left-out rows; any other status counts as before, only the chosen column is read, and choosing
  "None" counts every row. Nothing about the column is stored.
- **Add from a file reads a GnuCash book** ([8h]) — drop a GnuCash book (the `.gnucash` file,
  compressed as GnuCash saves it, or plain XML) where you drop a spreadsheet. DotAmi lists every
  account in it, with the ones GnuCash marks as income already ticked; tick or untick any of them,
  since an income account can also hold interest or GST/HST you collected. The monthly totals of
  the ticked accounts follow, one list per currency, exact to the cent, with what was left out and
  why, and the note "DotAmi read your last save" (changes not yet saved in GnuCash aren't in it).
  Review sends only those totals to the agree prompt; nothing counts until you agree. Books up to
  50 MB are read in the background, so the window stays usable, and a read is stopped after a
  minute. A book from a newer GnuCash, with a feature, account type or part DotAmi doesn't know,
  is turned away with that thing's name. Figures from a book are listed under **Books / file**.
- **A note beside a ticked book account that isn't income** ([8h]) — tick a bank, expense or other
  account GnuCash doesn't mark as income, and a plain note appears under it: "This isn't an income
  account in your book. If a sale also lands here, it may be counted twice." A sale is posted to
  both the income account and the bank, so ticking both adds it up twice. The note is all it does:
  the tick stays yours, the account is still counted, and nothing is blocked.
- **Bank and card accounts, the groundwork** ([8g]; nothing new to see until the statement screen
  arrives) — DotAmi can now keep a list of the bank and card accounts you allow it to read
  statements from, each under your own name for it ("Business chequing", "Visa ending 1234"), with
  which button you pressed on the warning (Allow once, Always allow this account, Always allow
  every account) and the day. A name may hold four digits only as "ending" plus four digits at the
  end; any other run of four or more digits is refused, so an account number can't slip in, and no
  account or card number is ever kept. Settings lists each account under *Bank and card records*
  with a *Take back*, and the Delete menu on *What DotAmi knows about you* gets a *Your bank and
  card accounts* box. The *Bank and card records* switch itself stays marked "not built yet": it,
  the warning and the statement screen arrive together, so no switch shows that does nothing, and
  until then nothing can add an account. The words of both warnings are written and reviewed now,
  in the settings list. Only DotAmi's own window can list, allow or take back an account, never an
  agent.
- **Licences** — a new page listing every piece of other people's work DotAmi ships with: each
  package, its version, its licence, where it ships, and the licence's own words (open an entry to
  read it). Reached from Settings → Updates, and in the desktop app from Help → Licences. The
  installer now carries the same list as `THIRD-PARTY-NOTICES.txt` beside DotAmi.exe, next to
  Electron's licence and Chromium's notices. The list is written from the packages themselves each
  time the app is built, and building the installer stops if a package that ships has no entry, so
  the minified app no longer drops the notices its packages' licences ask to be kept.
- **Delete can clear the safety copies, and finishes a wipe that was cut short** ([8d]) — the Delete
  list gets one more tick-box, "Safety copies in the backups folder", warning that afterwards only a
  backup you saved somewhere else could bring anything back. Only the copies DotAmi made itself are
  deleted; anything else in that folder stays, and a link out of the folder is never followed. If a
  wipe can't finish (the computer is busy, the disk is full), DotAmi leaves a small note beside the
  data file and the desktop app finishes the wipe the next time it starts. It does this only when
  that note is there, never on an ordinary start. The page also says when an earlier Delete hasn't
  finished, with "Finish it now".
- **Receipts** ([8i]) — *Add a receipt* on a record you agreed to keeps a copy of the file in a
  `receipts` folder beside DotAmi's data file: a JPEG, PNG or WebP picture or a PDF, up to 10 MB.
  DotAmi decides what a file is from what is inside it, not its name, refuses anything else (an SVG
  or a web page can carry a script), and refuses a picture too large to show safely. It names the copy
  itself with a random string; your file's name is never sent or kept. You are told first that the copy
  is kept exactly as you give it, so whatever is printed on it is kept too. *Remove receipt* deletes
  DotAmi's copy and keeps the record.
- **iPhone (HEIC) photos as receipts** ([8i]) — a HEIC photo is kept exactly as you give it, like any
  receipt, and *Show receipt* shows it: DotAmi reads the photo's container with its own code, in a
  worker that can't connect anywhere, and the computer's graphics chip decodes the picture (option D
  of `docs/connectors/heic-decoder-review.md`, chosen by the maintainer after a double-check). It works
  on computers whose graphics driver decodes HEVC; where it can't, the photo is still kept and DotAmi
  says so, and how to see it. A HEIC is decoded only when you click *Show receipt*, and after one fails
  DotAmi doesn't try another until it restarts. Bursts, animations and layered HEIF pictures are
  refused, and so is a HEIC whose tiles would ask the graphics chip to decode more than the pixel
  caps allow. Not tried on a Mac yet.
- **Show receipt** — a receipt opens inside DotAmi: a picture as it is, a PDF drawn page by page.
  Nothing in a receipt can be clicked or run (a PDF's links, forms and scripts do nothing), nothing
  is fetched from the internet, and DotAmi checks the file is the one you added before showing it;
  a file changed or replaced on your computer since then is refused, with what to do. A PDF shows at
  most 20 pages, and fewer when its pages are very large (80 megapixels in all), saying how many.
- **Backups hold your receipts** — *File → Back up…* now puts every receipt file in the backup with
  the data, locked by the same passphrase if you chose one, and says how many went in. *Restore*
  brings them back; the receipts already on this computer go to the backups folder beside the safety
  copy. Backups are now written and read a piece at a time, so a big data file or many receipts
  don't need more memory. Backups made by earlier versions still restore (they hold no receipts,
  and the question before restoring says so).
- **Your receipts on the Delete menu** — a box of its own that removes every receipt, files
  included, and keeps the records. *Your expense records* now takes their receipts with them.
  Deleting your ideas keeps their records and so their receipts. A receipt file left behind (another
  program had it open) is removed the next time you add or delete one; a file you put in the
  folder yourself is never touched. If DotAmi stopped half-way through adding a receipt, the next
  add or delete finishes it (after checking the file is the one it started with) instead of
  throwing the only copy away. The Settings page now says the receipts folder sits beside the data
  file, and that copying both is a backup when running from source.
- **Your receipts are encrypted in the desktop app** ([8i], the maintainer's decision of 2026-10-09)
  — each receipt file is locked (AES-256-GCM) with a key that Windows keeps for your Windows account
  only. Windows already keeps other standard accounts out of your data folder; the encryption means
  an administrator account, a copy of the data folder, or the disk read outside Windows can't read
  them either. Receipts you already have are encrypted the first time this version starts, one at a
  time, without ever risking one. Backups still hold your receipts and still restore on another
  computer; without a passphrase the receipts in a backup aren't encrypted, and the backup window
  says so. Losing the key (a Windows profile reset, the data folder moved to another account) loses
  the receipts except those in a backup; Settings, *What DotAmi knows about you* and the note before
  adding a receipt say so. If the key can't be opened, or the key file `receipts.key` is deleted while
  receipts are encrypted, DotAmi changes nothing and never makes a new key over them: Settings, *What
  DotAmi knows about you* and the Expenses page say so in amber, and what to do (put the file back,
  restore a backup, or delete the receipts). The data file itself is **not** encrypted, and Settings says that too. A
  copy run from source has no key store, so its receipts stay unencrypted, and it says so. The very
  first start of a new data folder takes about ten seconds longer: the key is saved only once Windows
  has saved its own part of it.
  Design: [expense-records.md § 9](docs/architecture/expense-records.md#9-encrypting-the-receipts-the-design-2026-10-09).
- **Delete** ([8d]) — "What DotAmi knows about you" gets one Delete button. It opens a list of what
  you can delete: your ideas (with their notes, links and map progress), your figures, your expense
  records, your statements ("In your words", all of them at once, never one by one) and your
  settings. Each box says what else goes with it (deleting ideas also deletes their figures and map
  progress; their expense records stay, counted, as "not attached yet") and has a Learn more. A cited line says Delete doesn't touch your own
  books, and that the CRA says business records are generally kept six years. DotAmi asks twice,
  refuses if anything changed in between, deletes in one step (a failure part-way deletes nothing),
  then wipes the deleted records out of the data file so they can't be dug back out of it. Only
  DotAmi's own window can do this, never an agent. The list says plainly what it doesn't reach yet:
  the safety copies in the backups folder and what the desktop window stored in earlier launches.
  "Remembered columns" has its place on the list, switched off until DotAmi remembers columns.
- **Add from last year's return** ([8f], first step) — a new button under *Your figures*. Drop the
  PDF of last year's return that your tax software saved, and for each T2125 (Statement of Business
  or Professional Activities) in it DotAmi shows lines 8299, 9368, 9369 and 9946, the page each is
  printed on and the amount beside it. Nothing is added to your figures or kept yet: you look, and
  Close forgets the file. A scan or photo, a password-locked PDF, or a return without a T2125 gets a
  plain sentence saying why and what to do instead. The PDF is read on your computer, inside the
  app's window, by Mozilla's PDF reader (pdf.js), which DotAmi pinned and reviewed and runs in a
  separate worker that can't connect to anything.
- **A reader for hledger and Ledger journals** ([8h], core only; no screen yet, so nothing changes
  for you today) — DotAmi's own code for the plain-text books hledger and Ledger keep. It turns a
  journal into its accounts and their monthly totals: dates, transactions, postings, amounts with
  the currency on either side, a point or a comma as the decimal mark, account declarations and
  their types, and comments. Totals are exact cents, one list per currency, never rounded or
  converted; a symbol like `$` counts as a currency only once you say which one it is. Anything it
  doesn't fully understand (include files, periodic or automated transactions, balance assignments,
  value expressions, unknown directives, an amount like `1,000` that one program reads as a
  thousand and another as one) turns the journal away with what it was and its line number, never
  quoting the line. So does a transaction that doesn't add up, including one paid in another
  currency, and a comment block left open over dated lines, which would otherwise make months
  quietly disappear. Descriptions, payees and comments are never kept. It was written from hledger's
  published manual, not from hledger's code (`docs/connectors/journal-reader.md`). Tested on
  invented journals only.
- **"Add from a file" says how far it has been tested** — once a file is read, one line says that
  each accounting program's export was tested on files shaped from that program's help pages, not
  on real exports, so check the columns and totals.
- **Add to my calendar** ([8e]) — beside the Figure reminders tick-boxes on the settings page, a
  button saves a calendar file (.ics) with one repeating event per ticked box: *"Bring your DotAmi
  figures up to date"* on the first day after each month, quarter or year ends. Open it with your
  calendar app or use its Import menu; Google Calendar imports a file only on a computer, at
  calendar.google.com (Settings, then Import & export). No real calendar import has been tested
  yet. Importing the same file twice adds a second copy, and the page says so. The file is made
  inside the page and nothing is sent anywhere. It holds only general words (no amounts, no idea names), because a
  calendar that syncs online shares its events with the company that runs it. The calendar can't
  see DotAmi, so it reminds you whether or not your figures are already in, and the page says so.
- **Saving a file in the desktop app asks where** — a file made in the page (the calendar file, a
  playbook) now opens a Save dialog with the file's own name; Cancel saves nothing. Only DotAmi's
  own pages can start a save.
- **Two-digit years on "Add from a file"** ([8c-3]) — a file with dates like 12-03-05 (Sage 50) or
  03.12.26 (FreshBooks) used to find no dates at all. Now it gets one question, "Is 05 the year
  2005?", with Yes and No, and no totals until it is answered. DotAmi never picks the century
  itself. The answer is for that file only: the next file is asked again. The year is taken to be
  the last number, as in those programs' short dates.
- **Every file's preview says how its dates were read** — above the monthly totals, the earliest
  and latest date in words ("Dates read: 3 December 2005 to 28 February 2006"), to check against
  the file. A date in a month that isn't over yet is included, so a year read wrong can't hide there.
- **"These dates are right" on "Add from a file"** ([8c-3]) — a tick-box beside the "Dates read"
  line that must be ticked before Review opens the agree prompt ("These months are right" for a
  report with the months across the top). Choosing another file, date column, date order or
  century answer empties it again, and going back to an earlier answer doesn't tick it again by
  itself. Retyping the currency or changing the amount column leaves it ticked. The tick is held
  only on the screen; nothing new is kept or sent.
- **Reports with the months across the top on "Add from a file"** ([8c-3]) — a report with one
  column per month, like FreshBooks' Revenue by Client, used to find no column names and add up
  nothing. A new "The file has" choice says whether the file has one row per sale with a date, or
  the months across the top; DotAmi starts on months across only when it finds no dates on the
  rows and a row of month names above some amounts, and says to check it. You pick the row holding
  the month names and where the totals come from: every row added down each month (the file's own
  totals rows left out, while a client whose name starts with "Total" is still counted), or one
  row only, such as the file's Total row. The screen lists the
  columns it read as months and the ones it didn't add (Client, Total). Month names are read in
  English and French with a four-digit year (Jul 2026, juillet 2026, 2026-07, 07/2026); a name
  that only looks like a month (Jul, Jul 26, a whole date) stops the table and the screen names
  the column, rather than guess the year. Left-out cells are listed the way Excel names them (C6).
  These figures go to the agree prompt without a row count: one client row goes into every month,
  so adding the months' counts would show more rows than the file has.
- **A report with no dates says which report to export instead** — Wave's Income by Customer (one
  total per customer, no dates) now gets a sentence naming Wave's Account Transactions report,
  which has a date on every line. Any other file with no date and no month at all is told to
  export a report that has a date on every sale.

### Changed
- **DotAmi's database layer now reads and writes through Prisma's adapter for `better-sqlite3`**
  ([8i], the first step of encrypting the data file; the maintainer's decision of 2026-10-10) — the
  package behind it is `better-sqlite3-multiple-ciphers` 13.0.3 (MIT; SQLite 3.53.4 with an
  encryption extension), with `@prisma/adapter-better-sqlite3` 6.19.3 (Apache-2.0), both pinned. Nothing
  is encrypted yet and nothing looks different: dates are stored as before (whole milliseconds), a
  transaction that rolls back no longer can take another request's write with it, and "database is
  locked" keeps SQLite's words. Measured first: the ideas, map, Expenses and *What DotAmi knows about
  you* pages are within a few milliseconds of before; the start loads the adapter in 16 to 30 ms more
  (`docs/architecture/database-encryption.md` § 14, `scripts/measure-database-adapter.ts`). The
  desktop app keeps only this computer's prebuilt SQLite (2.4 MB) and removes `DEBUG` from its
  server's environment, because the adapter's debug output prints query values.
- **Requests up to 16 MB reach DotAmi's routes whole** (`next.config.mjs`,
  `middlewareClientMaxBodySize`). Next cut every request body at 10 MiB on its way through
  `middleware.ts`, so a receipt near the 10 MB cap (sent as base64, about 14 MB) arrived broken and
  was refused with "Invalid JSON". Each route still has its own, smaller limit.
- **A database update** adds one table, `Receipt`, describing each receipt file; nothing else in
  the data file is touched (a test seeds ideas, figures, links, map progress, settings and expense
  records and checks each after the update), and the app backs the file up first.
- **A database update** rebuilds the expense records table only, so a record's idea can be empty
  (and is emptied, not deleted, when its idea is deleted) and the new fields fit; your ideas, figures, links, map progress, settings and existing expense records
  are kept as they are (a test seeds each and checks it after the update), and the app backs the
  file up first.
- **The desktop app is about 30 MB smaller once installed** (the installer about 8 MB smaller). Its
  server no longer carries the image library sharp (with libvips, LGPL-3.0-or-later) or the
  TypeScript compiler, which Next.js's build copied in although DotAmi never resizes an image and
  never compiles code while it runs, nor the small packages only those two needed. Next's image
  optimiser is switched off in the desktop app, so its address answers "not found" instead of
  reaching for the missing library. Their entries leave the app's licence list; nothing changes on
  screen otherwise. A copy run from the source code is unchanged.
- **A PDF dropped on "Add from a file"** now says it is a PDF and points to *Add from last year's
  return*, instead of "That isn't a spreadsheet".
- **Running DotAmi from its source code no longer reports to Next.js.** `npm run dev`, `npm run build`,
  `npm run start` and `npm run lint` now start Next.js with its anonymous usage reports switched off, as
  the Prisma scripts, CI and the desktop app already did; one small script switches both
  (`scripts/telemetry-off.mjs`), and works the same from cmd, PowerShell and bash. Still to set by hand:
  `npm ci` runs Prisma once on its own, and `npx next` / `npx prisma` typed by hand skip the scripts.
  `npm run dev` still asks npm's registry which Next.js version is newest; nothing turns that off.
  The settings page and README say so.
- **Practice files for Wave, FreshBooks, Sage Accounting and Sage 50 Canadian** (behind the scenes,
  nothing changes on screen beyond the "Add from a file" line under Added) — invented files laid out from each program's own
  help pages, plus Xero's Receivable Invoice Detail, each checked to the cent. They found nine
  things DotAmi gets wrong today, now written down as tests that fail the day each is fixed: a
  refund in a Wave ledger, voided and draft invoices counted as sales, FreshBooks' summary block
  taken for the column names, two-digit years, months across the top and a Wave report with no
  dates (those three since fixed, under Added), a French Sage 50 file with several comma-decimal columns split on its
  commas, and a formula saved with no value reported as an empty amount (those two since fixed,
  under Fixed). See docs/connectors/practice-files.md.

### Documented
- **The privacy log** (`docs/privacy-log.md`) — what each version keeps, sends, ships and asks you to
  agree to, from 0.1.0 on, and what the future privacy policy will need to say. Every change that
  affects it adds a line under [Unreleased]; a test fails when a version has no section.
- **A review of the ways to show iPhone (HEIC) photos as receipts** ([8i]) — every decoder found
  (libheif in WebAssembly, the packages labelled MIT that carry it, two new permissive decoders, the
  graphics chip through Chromium's WebCodecs, Windows' own codec), with its licence, security, size
  and which computers it works on (including that DotAmi's worker policy blocks WebAssembly today, so
  every WebAssembly decoder needs that policy opened first), and a list of options with their costs
  for the maintainer to choose from. Nothing changes in the app: HEIC is still refused
  (`docs/connectors/heic-decoder-review.md`).
- **A design for encrypting the database file** ([8i]) — what it would protect and what it
  wouldn't, the key (wrapped by Windows' per-user protection, never in a backup), why Prisma's
  built-in engine and Node's own SQLite can't open an encrypted file, how the desktop migrator,
  backups and restore would change, encrypting an existing file once without ever losing data, a
  copy run from source (stays unencrypted, and says so), and losing the key. With reviews of the
  three candidate packages (`better-sqlite3-multiple-ciphers` with Prisma's adapter, `libsql`, the
  SQLCipher packages), the choices put to the maintainer with their costs, and the maintainer's four
  decisions of 2026-10-10 (option A, measured first; backups only plus "Start fresh"; a passphrase
  required on every backup; "Not now" and "Never" allowed). Nothing changes in the app
  (`docs/architecture/database-encryption.md`).

### Fixed
- **An encrypted data file left mid-write by a power cut no longer stops every start** ([8i]) — when
  the server was cut off in the middle of a write, SQLite leaves a journal beside the file to undo it,
  and the start's check that the key opens the file was read-only, so SQLite couldn't undo the write and
  every start stopped with "DotAmi couldn't start.". The check now lets SQLite undo the half-done write
  first, with the file's key; a wrong key is refused there and touches none of the data. This bug was on main
  since the data file was first encrypted, and 0.3.0 would have been the first release with it.
- **Turning locking off can't lock DotAmi out** ([8i]) — a safety copy deleted from the Delete menu
  while its encrypted original was still waiting to be wiped no longer stops every later start; a
  readable data file is no longer shown as locked (the lost-key window) just because a wipe was still
  owed; and anything that goes wrong before the swap, such as a full disk, now leaves the file encrypted,
  removes the half-made copy and says why ("Free up some space"), instead of stopping every start with
  "DotAmi couldn't start.". A second rename another program refuses puts the encrypted file back.
- **A French CSV with several amount columns is read on "Add from a file"** ([8c-3]) — a file saved
  with semicolons and amounts like "1 000,00" in several columns (Sage 50 Canadian in French) was
  split on its commas, so no column names were found and nothing was added up. When the commas on
  the lines that split on semicolons sit mostly inside amounts, DotAmi now reads the file on its
  semicolons, also when a description holds a comma ("Design, impressions"). A comma file whose
  commas sit in its text still reads on its commas when a semicolon turns up in it.
- **An Excel formula with no saved value is no longer called an empty amount** ([8c-3]) — some
  programs (Xero says so for its Excel reports) leave a sum for Excel to work out when the file is
  opened, so the cell holds a formula and no number until the file is saved again in Excel. Such a
  row was listed as "a date but no amount". Now it is listed as a formula Excel didn't save a value
  for, with what to do: open the file in Excel, click Enable Editing if it asks, save it, and drop
  it again. DotAmi still never works a formula out itself, so nothing is guessed for that row. The
  same goes for a cell under a month in a report with the months across the top.
- **A FreshBooks file with a summary on top opens on its real column names** ([8c-3]) — FreshBooks'
  Invoice Details puts a short summary ("Total Invoiced, Total Paid" over two figures) above the
  table, and "Add from a file" took the summary's two titles for the column names, with "Total
  Paid" pre-filled as the amount. It now takes the wider row of column names under the summary,
  the one that names the date column. A sheet whose first row of names already says "Date" keeps
  it, and a row you pick yourself is never moved.
- **The desktop app says an update is coming as soon as it finds one.** It used to download the
  new version (about 130 MB) in silence and speak only when it was ready, so at start-up the
  update seemed slow to appear. Now a message says *"DotAmi (new version) is available, downloading
  now"* right away, without blocking the app, and the app's taskbar button fills up as it
  downloads. When it's ready you're asked the same question as before, *Restart and update* or
  *Later*; nothing installs without that click. If the download fails, you're told nothing was
  installed. The version you're running is the one that shows this, so you'll first see it on the
  update after the one that brings it.
- **A start that stops part-way now leaves its reason in the log.** The desktop app's log
  (`logs/server.log` in its data folder) was written in the background, so a start that was ended
  or failed while it updated the database left no line at all, not even "starting DotAmi" (seen on
  2026-10-08 during the update to 0.2.1; the data was unharmed). Every line is now written to the
  disk straight away, including what stopped the start (DotAmi's message and the error's name and
  code), and a start made by the updater says so. If the log itself can't be opened, DotAmi starts
  without it instead of refusing to start.
- **The browser tests no longer trip the app's own rate limits** (developers only; the app's limits
  are unchanged). Every browser test reaches the test server as the same client, so as the suite
  grew it made more settings calls in a minute than a person would, and on a fast computer tests
  failed with "Too many requests" (429). The test server now starts with
  `DOTAMI_E2E_RATE_LIMITS=opt-in` (set only in `playwright.config.ts`; the desktop app removes it
  from its server): a request counts toward a limit only when it names its own bucket in the
  `x-dotami-e2e-rate-limit` header. `e2e/rate-limit.spec.ts` does, and shows the settings limit of
  120 a minute still refusing the 121st request, and that the suite's other requests aren't counted;
  the desktop test shows the switch never reaches the desktop app.
- **A browser-test run can no longer use another run's server.** The run used to start testing as
  soon as anything answered on its port, so when runs from two checkouts overlapped, the second
  one's tests reached the first one's server and database, and the two tests that put bank and card
  accounts straight into the test database found their lists missing. A run now waits for its own
  server to say it is ready, and stops with a plain message when the port is already taken
  (`e2e/port-free.mjs`).

### Security
- **Workers started from DotAmi's own script files can't connect anywhere.** A browser applies a
  worker's own response policy, not the page's, so Next's static files now carry one that allows
  DotAmi's scripts and nothing else. No worker before the return reader loaded from those files.
- **The answer carrying a receipt's bytes has a sandbox policy** (`default-src 'none';
  frame-ancestors 'none'; sandbox`), set in `next.config.mjs` as well as the route, since Next's
  general headers would otherwise replace the route's own. Were it ever loaded as a page, nothing in
  it could run or load.

## [0.2.1] — 2026-10-08

Your figures arrive: totals you agree to on the ideas page, added by hand or from an Excel or CSV
export, with reminders when a month, quarter or year ends without them. Behind the scenes, the
store for business expense records and a bank-file (OFX) reader are in place; neither has a screen
yet. Updating from 0.2.0 adds three small tables to your data file (figures, settings, expense
records) without touching your ideas, links or map progress; the app backs the file up first.

### Added
- **Your figures** ([8a]) — on the ideas page, totals you've agreed to (revenue for now), never
  your transactions. Where they settle a rule, the map uses them instead of your estimates: the
  GST/HST card says what your confirmed quarters add up to, and *"From your records"* with the
  source. Only figures that are exactly a calendar month or quarter are counted; nothing is split,
  converted or added twice, and the card says what it left out.
- **The agree prompt** ([8b]) — nothing counts until you agree: figures grouped by where they came
  from, amounts editable, *Agree* or *No, I'll do it myself*. Closing it confirms nothing, and only
  DotAmi's own page can confirm — the route importers and agents use can only propose.
- **Add from a file** ([8c]) — drop an Excel (.xlsx) or CSV export of your sales and DotAmi
  proposes one revenue total per month, each with how many rows it adds up. The file is read inside
  the app's window and never sent or kept; only the totals you agree to are saved. It finds the
  column names, guesses the date and amount columns only when their names make it clear, asks once
  when a date like 03/04/2026 could be read two ways, reads "1 234,56" and Windows-encoded French
  files, and lists every row it left out with the reason. Macro workbooks, old .xls or
  password-locked files, pictures renamed .xlsx and files over 10 MB are refused with what to do
  instead. Months already waiting or agreed with the same total aren't proposed twice. Every time,
  it first asks where the file is from; a bank or credit card file is turned away without being
  opened, since bank statements aren't supported yet.
- **A "Type column" for files that list a sale and its payment** — QuickBooks' transaction lists
  hold an invoice and then a Payment row for the same money, which was added up twice. "Add from a
  file" now has an optional Type column, pre-filled only when a column is headed exactly
  "Transaction Type" (a bare "Type" column is picked by hand). Rows typed Payment or Deposit are left out of the totals and listed,
  with a note that in QuickBooks they are money received for a sale on another row and a way to
  undo it if they are the person's own sales ("choose None"); every other row counts as before, and
  choosing "None" counts every row. A Deposit made straight to an income account is also left out.
  Nothing about the column is stored.
- **A reminder in the agree prompt**: before the buttons, every time it opens, *"Double-check what
  DotAmi did, and how, before you agree."*
- **Figure reminders** ([8e]) — DotAmi's first setting you can change and keep. On the settings
  page, tick how often you'd like to be reminded to bring your figures up to date: monthly,
  quarterly and yearly, any combination or none. Each idea on the ideas page has a *Remind me about
  this idea* switch, off until you turn it on. Both survive closing the app. The choices sit in the data file in a new small settings table that later
  settings will share, they are listed on *What DotAmi knows about you*, and only DotAmi's own
  window can read or change them. A database update adds the table without touching your ideas,
  figures, links or map progress (a test proves it).
- **An OFX/QFX bank-file reader** ([8g]) — the code that will read the download most Canadian banks
  offer for Quicken and QuickBooks. Nothing on any screen uses it yet, so nothing changes for you
  today; "Add from a file" still turns bank files away. It is built on `ofx-js`, a free package
  someone else wrote, pinned at exactly 1.1.2 after it was read in full. The reader never lets
  an account, branch or bank number out (they are blanked even where a bank printed one in a
  memo, including the other account's number in a transfer between your own accounts), never counts a transaction that hasn't posted, applies the bank's corrections, counts a
  repeated transaction id once, and turns away a file that declares its own document type, two
  downloads pasted together (the package alone would silently keep only the first), a file with an
  unreasonable number of entries, and one it can't read with certainty (an amount like "1,000",
  which could be a thousand or one dollar, is kept as an unreadable row, never guessed). Tested on invented
  statements only.
- **The store for expense records** ([8i], first slice; no screen yet) — DotAmi can now hold single
  business expenses you agree to keep: the day, the amount and currency, who it was paid to and what
  for (your words), a category only if you pick one, and the seller's address and GST/HST number if
  you give them. Like figures, a record is only proposed until you agree to it in DotAmi's own
  window; an agent or a script can only propose; agreeing, taking back and turning down answer only to DotAmi's own window.
  There is no field for a bank or card number, DotAmi never picks a category or marks anything
  deductible, and a purchase can't be dated after your computer's own day. The records are in the
  data file's new expense table and counted on *What DotAmi knows about you*. A database update adds the
  table without touching your ideas, figures, links, map progress or settings (a test proves it).
  The screen to type a record, receipts and the other ways in come in later steps.
- **The reminder banner** ([8e]) — for each idea whose *Remind me about this idea* switch is on,
  and each of monthly, quarterly and yearly you ticked, DotAmi checks the most recent month,
  calendar quarter or year that has ended. If your agreed figures for that idea don't cover it, the
  ideas page and the idea's map say so: *"September 2026 ended and your figures for <idea> don't
  cover it"*, with **Add figures** (opens the figure entry) and **Not this time** (hides it until the
  next period of that cadence ends, and stays hidden after a restart). Only agreed figures count,
  and only ones inside the period: a quarterly figure covers the quarter but not each month for a
  monthly reminder, and three agreed monthly figures cover the quarter. Figures still waiting for
  your agreement don't count, and the banner says how many are waiting. It is worked out from your
  own day and your own figures on this computer, never shows an amount, and is left out when the
  figures can't be read rather than guessing. Your *Not this time* answers are kept inside the
  Figure reminders setting, so they are listed under *Your settings* on *What DotAmi knows about you*.

### Changed
- **"Today" for figures is your computer's own day.** The server used to decide in UTC, so for a few
  hours each Canadian evening it accepted a period ending "tomorrow". It now uses the day on this
  computer, which in the desktop app and a self-hosted copy is your day.

### Documented
- **Business expense records** ([8i]) — a design and a proposed privacy review for keeping single
  business expenses and their receipts, with the options and what each costs, and the maintainer's
  decisions of 2026-10-07 (single records with receipt files). The store for typed records is built
  (see Added); receipts and the screens are not (`docs/architecture/expense-records.md`).
- **A review of the OFX reader package** ([8g]) — what `ofx-js` 1.1.2 does line by line, what it
  does with a document-type declaration, huge or damaged files, repeated ids, pending rows,
  corrections, several accounts and character sets, the five things found and how each is handled,
  a comparison with `ofx-data-extractor`, and how to switch to an edited copy if one is ever needed
  (`docs/connectors/ofx-reader-review.md`).
- **"Totals, never single transactions" now says what is true.** Figures are still totals; the
  privacy review, the figures roadmap, the use-cases plan, the contract and the *Your figures* entry
  on *What DotAmi knows about you* now say that single business expense records are the one place
  DotAmi keeps single transactions, and a record only counts as kept once you agree to it. Receipts are still proposed.

### Fixed
- **"Add from a file" no longer pre-fills a price per item as the amount.** A column named
  UnitAmount, Unit Price, Rate, Price each or Prix unitaire is the price of one item, not what was
  sold: Xero's UnitAmount gave July $150 against a true $350. Those columns are left for you to
  pick; a real line total (LineAmount, Amount, Total Price) is still pre-filled, unless the sheet also has a tax
  column, when a "Total" may include the tax and is left for the person to pick, as before.
- **It pre-fills the invoice date, not the due date.** Names written without spaces (InvoiceDate,
  Invoice_Date) are now read as "date", and a due-date column (including the French
  "échéance") is never chosen by its name; it is pre-filled only when it is the one column that is
  mostly dates.
- **It pre-fills Date in a grouped report with one line per customer.** Customer-name rows and
  "Total for" rows no longer count against the date column. You still check every pick.
- The GST/HST card's CRA source had moved (the old page answered 404); it links to the new page.
- Releases: the workflow creates the draft first, so a release is one draft, not one per file — and
  the workflow file is valid again (that change had made it unreadable, so a version tag would have
  built nothing).

## [0.2.0] — 2026-10-06

The first desktop release: DotAmi in its own window on Windows, with an installer, an update
button, and backup and restore. The installer isn't code-signed yet, so Windows shows "Windows
protected your PC" on first install (More info → Run anyway).

### Added
- **The desktop app** (Windows first; `docs/architecture/desktop-app.md`): DotAmi in its own
  window, its data in one file in the app's own folder (`%APPDATA%\DotAmi`), its server listening
  on this computer only. The window shows only DotAmi's pages; outside links open in your browser.
- **An installer and the update button.** The installed app checks GitHub Releases when it
  starts (and on Help → Check for updates), downloads a newer version and **asks before
  installing it**. Releases are built by CI as drafts and reach installed apps only when the
  maintainer publishes them. Pre-release versions reach only pre-release copies.
- **Backup and restore** (File menu): one `.dotami-backup` file, locked with a passphrase if you
  choose (AES-256-GCM); a restore checks the file first, keeps a copy of what it replaces, and
  refuses a backup from a newer version.
- **Database updates the app applies itself**, keeping Prisma's own bookkeeping (checked against
  Prisma's `migrate status`): it backs the database up before changing it and refuses data saved
  by a newer version or a half-finished update.
- **The settings page** (`/settings`): every planned setting with its default, its warning and
  the task that brings it, plus what is true of this copy today — where the data is, what leaves
  the computer, how updates arrive, how to turn on disk encryption.
- Desktop tests (`npm run test:desktop`): start → describe a venture → close → start again; back
  up on one computer → restore on another. CI runs them on Windows against the packaged app.

### Changed
- Node 22.13 or later (the desktop app's database code uses Node's built-in SQLite); CI and
  `.nvmrc` use Node 24, the version inside the desktop app.
- The Prisma CLI's usage check-in (`checkpoint.prisma.io`) is switched off for the project's
  `prisma:*` scripts and in CI; the desktop app doesn't ship the Prisma CLI at all.
- README and the settings page now say what tools report while you build from source (Next.js
  telemetry, Prisma's check-in during `npm ci`) and how to stop it.

### Security
- **DotAmi answers only on this computer's own address.** A web page could use DNS rebinding to
  read and write DotAmi's data (a request carrying another site's name was answered). Every
  request whose Host isn't `localhost`, `127.0.0.1`, `[::1]` or `*.localhost` is now refused;
  `DOTAMI_ALLOWED_HOSTS` lists extra names for deliberate use on your own network.

### Also in 0.2.0 — earlier changes since the first snapshot (2026-09-20 → 10-03)

#### Added
- `npm run seed` — two invented ventures so a fresh clone shows a working map instead of an
  empty app.
- Per-request Content-Security-Policy on every page; fonts served from this origin instead of
  a third party.
- Byte caps, per-client rate limits and same-origin JSON checks on every write route.
- CodeQL and OpenSSF Scorecard workflows; Dependabot configuration; `.gitleaks.toml`.
- Prettier and `.editorconfig` (configured, not yet part of the gate).
- Node pinned (`.nvmrc`, `engines`) to match CI — Node 20 then; Node 22.13+ / 24 from this release (above).
- Issue chooser, bug-report template, `CODEOWNERS`, `CITATION.cff`, README badges.
- **Browser tests** (`npm run test:browser`, Playwright, `e2e/`): the real build on a fresh
  database, driven like a person — one sentence to a saved map, a stage change surviving a
  reload, the disclaimer footer inside the window. A CI job runs them on every pull request.

#### Changed
- **Database: PostgreSQL → SQLite (2026-09-28).** The whole database is now one file
  (`prisma/dotami.db` by default), so DotAmi needs no database server — the first step toward
  a desktop app. The four list fields are stored as JSON arrays. The eight PostgreSQL
  migrations are replaced by one SQLite starting migration (they remain in git history).
  **If you already run DotAmi on PostgreSQL:** a fresh SQLite file starts empty. Stay on the
  commit before this change until a copy script lands, or re-enter your ventures; nothing is
  deleted from your PostgreSQL database.
- The database layer now has a test: `tests/db-roundtrip.spec.ts` migrates a throwaway SQLite
  file, saves and reloads ventures, links and statements, and deletes the file.
- Stack moved to Next.js 15.5 / React 19 / Vitest 4. The 14.x line had no fix for
  GHSA-p293-qw3h-jr36 (unauthenticated remote code execution on Windows hosts).
- The dev server and the documented Postgres container bind to `127.0.0.1`, not every
  interface.
- `@anthropic-ai/sdk` 0.92 → 0.127 (the optional intake parser's only dependency).
- Recharts removed — nothing imported it after the projection footer was cut.

#### Fixed
- **The landing page and the intake were dead in production builds** (`npm run build && npm
  start`) from 2026-09-21: they were pre-rendered at build time, so their scripts carried no CSP
  nonce and the browser blocked every one — the text box filled, but "Map it" never enabled.
  Development mode renders per request, so it never showed. Every page now renders per request
  (`app/layout.tsx`), as the Next.js CSP guide requires. Found by the first browser test.
- Links built from data the app did not write are restricted to absolute `https:` URLs.
- `deepmerge-ts` forced to 8.x (GHSA-ggr8-5vv4-36mx). It arrives through Prisma's CLI and
  no Prisma release — including 7.10 — has moved off the vulnerable 7.x yet.
- Documents that described a CI job, a hosted deploy and file paths that do not exist.

## [0.1.0] — 2026-09-20

### Added
- First public release: seven catalogs (74 citations) behind a deterministic rules engine,
  the intake, the map, saved ideas, the JSON readout, and the optional local statute store.
