# OpenPMS-Dental-Web: working notes for Claude

The web app version of Open PMS - Dental: a Rust web server and a React page, over the OpenPMS API. **Status: design; no application code yet.** Nothing is
built before the owner has read the design and said so.

**Read first:** `README.md`, then `docs/design.md`. For a page: its line in `docs/parity.md`, `docs/ui.md`, and the window's source in the Windows app.

## Before every commit

```sh
python3 tools/parity.py --spec ../OpenPMS-Dental-API   # no line may begin with FAULT
```

It checks that every window and menu entry has a place, that every operation a document names exists, and that links lead somewhere. Never edit
the parts of `docs/parity.md` between `generated` marks or the two `docs/parity-*.tsv`: change `docs/inventory/judged-*.tsv` and run it again.
`derived-*.tsv` come from `tools/inventory.py`.

## This repository is public

- **Practice-neutral.** No practice's name, people, computers, addresses, devices, plans or progress. Write "a practice", "the server".
- **Invented data only**, in tests, pictures and examples: phone numbers 555-01xx, mail at example.com.
- **Nothing from private repositories or documents**, no quotes and no names of what stands only there.
- **No descriptions of procedure codes** that belong to others; tests use made-up codes and words.
- No secrets, and no weakness of any program described here. Those go to the owner.

## Hard rules

- **No database access, ever.** Everything goes through the API. The browser talks only to the web server, never to the API.
- **The API decides:** permissions, amounts, estimates, balances, rules. The page shows; the web server passes on. No rule about patients or
  money in either.
- **Few new operations.** In this order: a plain table operation; a part or filter of an existing one; one read for a screen; one action for a whole
  save; a new one only when none of these can do it, with the reason written in `docs/parity.md`.
- **Staff sign in with their Windows account** to this app. No passwords are kept, logged or sent to the API.
- **No patient data** in browser storage, caches, addresses, titles, logs or measurements. Addresses carry numbers only.
- **Nothing calls out.** No foreign scripts, fonts, counting or error services. Outside connections are off until a practice turns them on.
- **No security by obscurity.** It must hold when an attacker knows all of this repository.

## The app

- **Parity is what a person can do, not the windows** (owner, 2026-12-31). Web navigation, Open Dental's names, order, words and colors. Nothing is dropped
  silently: each old function has a named place.
- **Before building a page, read the whole window it replaces** in the Windows app, and write down what it shows, checks, asks and saves. Work in the order of
  `docs/plan.md`, "Working in parallel".
- **No everyday task takes more steps than before.**
- A module imports only from `app`, `ui` and `api`. What two modules need goes there, through whoever looks after the shared parts.
- A missing permission doesn't hide a button; the button says which permission is needed.
- Every save sends its `If-Match` and an `Idempotency-Key`. `save_in_doubt` is shown and never repeated by the page.
- Names where staff look, numbers where tools look.
- Values that shape how a practice runs are settings in Open PMS, never constants.
- Everything one sees is in American English. Everything works by keyboard; axe finds nothing.

## Dependencies

Only what `docs/decisions.md` lists. Adding one needs a line there: what for, why this one, license, who looks after it. It must fit
AGPL-3.0-or-later.

## Tests

- Tests remove what they make. They run against made-up answers or the API's trial server, never against a practice's server.
- A page is complete only when the same task in both apps on the same data leaves the same records and audit lines.
- GitHub Actions may be used here, as the repository is public.

## Git and documents

- Work on `main`, no branches and no pull requests. Commit only your own files.
- Documents say what is true now. A change that alters something changes its documents in the same commit.
- Decisions stand in `docs/decisions.md` with date and, where the owner decided, the owner's words.
