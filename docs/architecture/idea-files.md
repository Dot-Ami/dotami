# Idea files: one idea saved as a file of its own

Story S2.5.51, pull request 2 (tasks 51a and 51c). The maintainer's picks of 2026-11-29 (f1 to f13) are the
rules this page follows; each is named where it applies. Status: **the layout is written, and the code that
writes and reads it is built and tested, with no screen.** Nothing in DotAmi calls it yet. Save, Open, the
ideas folder and where they sit on a screen are later pull requests (51b to 51e), drawn first for the
maintainer's picks.

## 1. What an idea file is

An idea file holds **one idea's own answers**, as readable text inside a locked wrapper, so a person can name
it, move it and open it again. DotAmi still works from its data file (`dotami.db`) exactly as it does today
(f3 A); Save makes a copy of one idea, Open reads one back. It is a second kind of DotAmi file beside the
backup (`.dotami-backup`), built from the backup's parts and given **its own first line, so one can never be
mistaken for the other**. The backup stays what it is: everything at once, for a new computer.

- Ending: `.dotami-idea` (f13 A). The first line of the file's bytes is `DOTAMI-IDEA` and a new line.
- One file per idea (f2 A).
- **Every file has a passphrase** (f9 A, the maintainer's rule that a backup needs one, kept). The writer
  refuses an empty one and has no way around it. The reader refuses a file with no lock: DotAmi never writes
  one, so one that turns up was made by something else.
- Code: `desktop/idea-file.mjs` (the wrapper: write, read, lock, check) and `lib/idea-file/rows.ts` (one idea's
  rows out of the data file and back in). Tests: `tests/idea-file.spec.ts`.

## 2. The wrapper

```
12 bytes   the text "DOTAMI-IDEA\n"
 4 bytes   header length L, unsigned 32-bit big-endian
 L bytes   the header: UTF-8 JSON, readable without the passphrase
payload    the parts, one after another, as one AES-256-GCM ciphertext
16 bytes   the GCM tag
```

The header carries only: `layout` (1), `kind` ("idea"), `appVersion` (the DotAmi that wrote it), `createdAt`
(the day and moment it was saved), `catalogs` (the catalog version its ids belong to, `v2026`), `parts` (each
part's name, size and SHA-256 fingerprint) and `encryption` (the lock's settings, the salt and the nonce).
**The header holds none of the person's words**: not the idea's name, not a place, not a number. Anyone can read
the header without the passphrase; it says "this is a DotAmi idea file, layout 1, saved by 0.4.1 on this
day", and nothing about the idea.

The lock is the backup's: a key made from the passphrase with scrypt (the same settings, N 131072, r 8, p 1; a
test compares them with a real backup's header), and the header's exact bytes are covered by the tag, so a
changed version number, salt or size fails the check as a changed byte does. The file is written beside its
real name and renamed at the end, so a crash or a full disk never leaves half a file that looks finished.
Layout 1 has one part, `idea.json`. A later layout may add parts (a dated picture of what the map said, f5 B,
is not built).

## 3. What is inside, and what is never inside

`idea.json` holds `idea` (the idea's own answers) and `leftOut` (how many things were left out, as counts only).

**Inside (f5 A, the idea's own answers only):**

| What | From the data file | Notes |
|---|---|---|
| The idea | `Venture`: name, type, province, targets, structure, stage, the person's notes, goals, road, forks picked, target month, looking-for, job picked, area and region, and the moment each answer was kept | Enums as the app names them (`AB`, `SERVICE`). `createdAt` is kept: the day the idea was made is the person's history. |
| The map's progress | `ScenarioState`: the map's active, completed and hidden steps, and its answers | |
| Step progress | `StepProgress`: status, ticked "done when" lines, the status changes with their moments | Keyed by the road's and step's permanent ids ("IDs are forever"). |
| Figures | `Figure`: every row of the idea, whatever its state (proposed, agreed, taken back, discarded) | Amounts in whole cents as text, so no number is rounded. |
| Watched businesses | `WatchedBusiness`: name as typed, link, note, ads seen with the day | In unless the person unticks the box that says so (f7 B). |
| The sentence typed for the idea | `PersonStatement` rows tied to this idea: the words, the day the person said it, its kind | Word for word and dated, as DotAmi's rule says statements are kept. |

**Never inside, whatever is picked:**

| Never in an idea file | Why |
|---|---|
| Any key (`database.key`, `receipts.key`) | The keys are wrapped by Windows for one account on one computer, and "never in a backup or the log". The writer reads rows only; it never opens a key. |
| Anything about the person, not this idea: other statements, where they want to be, skill marks, the yearly income they want | f6 A. They belong to the person, not the idea. |
| Settings, bank and card account names, the placeholder account | They belong to this copy of DotAmi. |
| Anything of another idea, **including a link to it** | A link names the other idea. The file says only how many links were left out. |
| Expense records and their receipts | f8 A. They stay in DotAmi; the file says how many were attached to the idea. |
| Ids: the idea's, its rows', the person's | The file holds no id but the map's own key (`scenarioSeedKey`), used to tell whether an idea is already here (§ 6). Opening makes new rows with new ids. |
| Anything DotAmi worked out, and the catalogs | The map is worked out again from the answers each time it is drawn; "Catalogs are code, never rows." |
| The file's own name or place, in any log | The log holds "never your words or an amount". |

The reader checks every field of `idea.json` against this list, **field by field, and refuses a file with
anything extra or missing**. A key, another idea's row, a person-level statement or a link slipped in by
anything but this writer is refused as "not allowed in an idea file", and nothing is changed.

## 4. What the reader refuses (nothing is touched on any of these)

| Case | What the person is told (the reader's kind) |
|---|---|
| Not an idea file at all (random bytes, a backup, a raw database, an empty file, a header cut short) | "This file isn't a DotAmi idea file." (`not-an-idea-file`) |
| One byte changed, the file cut short or something added, a part's fingerprint not matching | "This idea file is damaged, so it can't be opened. Nothing was changed." (`damaged`) |
| Locked and no passphrase given | "This idea file is locked. Enter the passphrase you chose when you saved it." (`needs-passphrase`) |
| Wrong passphrase (a wrong passphrase and a changed file fail the same check, so the message covers both) | "The passphrase is wrong, or the file is damaged. Nothing was changed." (`cannot-decrypt`) |
| A layout newer than this DotAmi knows | "This idea file was saved by a newer DotAmi. Update DotAmi first, then open it. Nothing was changed." (`newer-layout`) |
| A file that is whole and unlocks, but holds something an idea file may not | "This file holds something an idea file may not hold, so it wasn't opened. Nothing was changed." (`content-not-allowed`) |

## 5. How a file made today opens in a later DotAmi (f11 A)

The file carries its layout number, the DotAmi version that wrote it and the catalog version its ids belong to.
**Older layouts always open and are brought up to date; newer ones are refused.** Layout 1 is the first, so
there is no older one yet; `tests/fixtures/idea-files/layout-1.dotami-idea` is a real layout-1 file kept as a
test, so any later layout that cannot open it fails the suite (the way two real backups are kept). Ids never
change meaning, so a road, step or job id in an old file points at the same thing. A test also fails the day
`Venture`, `ScenarioState`, `StepProgress`, `Figure`, `WatchedBusiness` or `PersonStatement` gains a column
that this page has not said is inside or left out, so the layout can't fall behind the data file by accident.

## 6. Putting an idea back (what Open will do; built and tested, not wired)

`placeIdea` writes one idea into the data file **in one transaction**: if anything fails, nothing is written.
`findIdeaHere` says whether an idea with the same map key is already in the data file; the question that follows
(f10 A: a second idea, replace it after a safety copy, or stop) is asked by the screen in a later pull request.

- **As a second idea**: new rows, a new map key, nothing of the existing idea touched.
- **As the same idea** (the caller has removed the existing one first, after the safety copy): the file's map key
  is kept. If an idea with that key is still here, placing it fails and writes nothing.
- The idea comes back with its own words and numbers exactly as saved. The moment it was last changed is the
  moment it was opened; DotAmi doesn't pretend it was edited earlier.
- **The sentence typed for the idea** comes back as a statement with its original day, tied to the opened idea.
  If the same words with the same day are already among the person's statements and tied to no idea (the state
  Delete leaves it in), that statement is tied to the opened idea instead of adding it twice. That is the only
  change this page makes to a statement row, and never to its words or day; a test pins both. If it is tied to
  another idea, a second row is added, so a second idea gets its own.

## 7. Privacy review: what to read before anything is stored

This is the section the maintainer reads before Save and Open reach a screen. The code in this pull request
stores nothing and is called by nothing: no screen, no menu, no route. It is the layout and the tested code
that the later pull requests will use.

1. **What the file holds that is personal.** Everything the person typed about the idea (its name, notes,
   goals, the sentence typed for it, the businesses they watch and their notes, the figures they agreed to).
   It is as private as the data file. It is **locked with a passphrase the person chooses**, so it is not
   readable by someone who finds it, and the header, which anyone can read, holds none of the person's words.
2. **A forgotten passphrase loses that copy for good.** The idea is still in DotAmi, so only the copy is lost.
   DotAmi never stores a passphrase and has no way to recover one.
3. **Other people.** A watched business can be one person trading under their own name, and a person's notes
   about it can name them. The file includes them unless the person unticks the box that says so (f7 B); with it
   unticked the file says how many it left out and not what they were. A link to another idea is never inside.
   The file is handed on by the person, not by DotAmi; whether DotAmi owes a warning when they do is a question
   already on the lawyer list (L74).
4. **What DotAmi cannot do.** It does not know where the person puts a file or a copy of one, so it cannot
   delete them. Deleting an idea in DotAmi does not delete its files, and the reverse. The screens say so when
   they are built (the privacy list says it already for backups).
5. **What leaves the computer: nothing.** Nothing here makes a network request. A cloud service that copies the
   folder a file sits in (L76) is the person's choice and outside DotAmi.
6. **Not recorded anywhere.** No log line names a file, a place or an idea's name.
7. **Not done in this pull request, so not yet in the privacy list or the log as kept things:** the ideas folder,
   the setting for its place, the new line under "Files you save yourself" and the counts of saves and opens.
   Each goes in with the pull request that builds it.
8. The written questions for the lawyer (L74, L75 on the layout being public under the Apache licence, L76) are
   unchanged and unanswered.

## 8. Calls made in this pull request that the maintainer may change

These are the small decisions the picks did not settle. Each is one line to change.

1. The reader refuses a file with no lock (f9 A says every file has one).
2. The file holds no ids at all, only the map's own key; opening makes new ones.
3. Tying an orphaned sentence back to its idea (§ 6) is the one update a statement row gets.
4. Every figure row of the idea goes in, including taken-back and discarded ones, as a backup carries them.
5. An idea file is read whole in memory and may be at most 32 MB: an idea is words and numbers, receipts are
   not in it, and a bigger file is not one DotAmi wrote.
6. An idea saved before maps had a key (`scenarioSeedKey` empty) can still be saved and opened; it can never
   be recognised as "already here", so opening it always makes a second idea.
