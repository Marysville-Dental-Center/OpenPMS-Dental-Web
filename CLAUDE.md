# OpenPMS-Dental-Web: working notes for Claude

The web app version of Open PMS - Dental: a Rust web server and a React page, over the OpenPMS API. **Status: built, being tested, betas only; anybody may try it at their own risk (owner, 2027-01-02)** (the Central Manager and the entries marked "Windows app" aren't built). All pages are
designed; the owner said yes to building them on 2027-01-01, those of every day first. Order: `docs/plan.md`.
Who has which folder: `docs/plan.md`, "Who has which folder". Change only your own.

**Read first:** `README.md`, then `docs/design.md`. For the helper: `docs/helper.md`. For what page and web server say to each other:
`docs/web-server.md`. For a page: its line in `docs/parity.md`, `docs/ui.md`, and the window's source in the Windows app.

## Before every commit

```sh
python3 tools/parity.py --spec ../OpenPMS-Dental-API   # no line may begin with FAULT
python3 tools/check_imports.py
cargo fmt --all --check && cargo clippy --workspace --all-targets --locked -- -D warnings && cargo test --workspace --locked
cd web && npm run check
```

GitHub runs the same (`.github/workflows/checks.yml`) and compiles the Rust part, so on a shared computer compile only when you need the running server.

`parity.py` checks that every window and menu entry has a place, that every operation a document names exists, and that links lead somewhere. Never edit the parts of
`docs/parity.md` and `docs/plan.md` between `generated` marks or the two `docs/parity-*.tsv`: change `docs/inventory/judged-*.tsv` and run it again. `derived-*.tsv`
come from `tools/inventory.py`.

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

- **Parity is what a person can do, not the windows** (owner, 2026-12-31). A web app's navigation and a look of its own, one blue
  throughout (owner, 2026-12-31), with Open Dental's names, words and order of things. Nothing is dropped
  silently: each old function has a named place.
- **Before building a page, read the whole window it replaces** in the Windows app, and write down what it shows, checks, asks and saves. Work in the order of
  `docs/plan.md`, "Working in parallel".
- **New features always into both programs** (owner, 2026-12-31). One description for both; rules, sums and checks go into the API, so that only the screens are
  made twice; a feature is done when both have it. Each gets a line in `docs/inventory/features.tsv`; `tools/parity.py` names what one program lacks.
- **Nothing is installed on a computer without a sensor.** Scanners and printers in the network are the web server's work. No scanners on USB (owner,
  2026-12-31). The helper takes X-rays only; it opens no other programs (owner, 2027-01-01).
- **Nothing about patients is kept in the browser**, also not for outages (owner, 2026-12-31).
- **No everyday task takes more steps than before.**
- A module imports only from `app`, `ui` and `api`. What two modules need goes there, through whoever looks after the shared parts.
- A missing permission doesn't hide an action: it stands under "…" with the name of the permission that is needed.
- Every save sends its `If-Match` and an `Idempotency-Key`. `save_in_doubt` is shown and never repeated by the page. Only a save that the page
  made by itself, such as the text of a commlog every ten seconds, goes again by itself, as the very same with its key (owner, 2027-01-01).
- Names where staff look, numbers where tools look.
- Values that shape how a practice runs are settings in Open PMS, never constants.
- Everything one sees is in American English. Everything works by keyboard; axe finds nothing.

## Dependencies

Only what `docs/decisions.md` lists, in exact versions (`Cargo.lock`, `web/package-lock.json`), without install scripts (`npm ci --ignore-scripts`). Adding one needs a line there: what for, why this one, license, who looks after it. It must fit
AGPL-3.0-or-later.

## Tests

- Tests remove what they make. They run against made-up answers or the API's trial server, never against a practice's server.
- A page is complete only when the same task in both apps on the same data leaves the same records and audit lines.
- GitHub Actions may be used here, as the repository is public.

## Git and documents

- Work on `main`, no branches and no pull requests. Commit only your own files.
- Documents say what is true now. A change that alters something changes its documents in the same commit.
- Decisions stand in `docs/decisions.md` with date and, where the owner decided, the owner's words.
