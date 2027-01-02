# Contributing

**Who pushes.** The maintainers work directly on `main`. Everybody else is welcome with an issue or a pull request from a fork. For anything larger than
a small fix, open an issue first: most of the design is decided ([docs/decisions.md](docs/decisions.md)), and the order of work is in
[docs/plan.md](docs/plan.md).

**Your contribution** is under this repository's license, AGPL-3.0-or-later ([LICENSE](LICENSE)). Say where code comes from if you didn't write it;
it must fit that license and is named in [NOTICE](NOTICE).

**Never in this repository:** patient data or anything about a real practice, secrets, descriptions of procedure codes that belong to others, a device
maker's software. Made-up people and numbers only (555-01xx, example.com).

## Running the checks

They are the ones GitHub runs for each push and pull request. Needed: Rust 1.93 or later, Node.js 22.12 or later, Python 3.

```sh
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo deny check                                 # needs cargo-deny

cd web
npm ci --ignore-scripts
npm run test:unit                                # the rules, without a page: seconds, so after every change
npm run check                                    # types, Biome, tests, build
npm run look                                     # opens the built pages in Chrome: widths, axe, the browser's storage

cd ..
python3 tools/check_imports.py                   # a module imports only from app, ui and api
python3 tools/check_days.py                      # no page cuts the day out of a moment in UTC
python3 tools/check_fields.py                    # no page takes a mistyped date or amount for empty
python3 tools/parity.py --spec ../OpenPMS-Dental-API    # the API specification, checked out beside this repository
python3 tools/places.py --check                 # the page's tables are as new as the parity tables
```

**GitHub runs all of it after each push, so nobody has to run all of it before** (owner, 2027-01-01). Before a push: the types, Biome, and the tests of the
modules that were touched. Who has pushed looks at GitHub's run, and what is red there is cured with the next push.

Build the page before the server if the server should serve it: `cargo build` puts what is in `web/dist` into the program.

```sh
cargo run -p web-server                          # http://127.0.0.1:8080
```

## The folders and tools

| Folder | What |
|---|---|
| `crates/` | The Rust programs and their parts: web server, API client, paper, scanning, helper |
| `web/` | The page |
| `packaging/` | The package for a practice's server, its setup, and the guide |
| `docs/` | The documents above |
| `tools/` | Scripts in Python 3, nothing to install |

| | |
|---|---|
| `tools/inventory.py` | Reads the windows and menus from the source of the Windows app, and the operations from the API specification |
| `tools/parity.py` | Joins them with the judged places, writes the tables of the parity document, checks links and names of operations |
| `tools/places.py` | Writes the page's tables of places and old names from the parity tables |
| `tools/check_imports.py` | Checks that no module of the page imports from another |
| `tools/check_days.py` | Checks that no page cuts the day out of a moment that comes in UTC: in the evening that is tomorrow's |
| `tools/check_fields.py` | Checks that no page throws away that a date, a time or an amount can't be read |
| `web/tools/pictures.mjs` | Makes the pictures in `docs/images` from the pages themselves, filled with the made-up world of `web/dev`. After a page has changed: `PICTURES_ONLY=chart node tools/pictures.mjs`, and look at it |

A security problem is reported privately: [SECURITY.md](SECURITY.md).
