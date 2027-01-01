# Open PMS - Dental for the web

The web app version of [Open PMS - Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental), a practice management program for dental offices: schedule,
patients, accounts, treatment plans, charts, images, insurance, reports and setup, in a browser on any computer or tablet of the practice.

**Status (January 1, 2027): being built, in the open. Not yet for a practice.** Most places of the [plan](docs/parity.md#the-places) have their page: the
appointment book and its lists, family and insurance, account and claims, treatment plans, the chart with its 3D tooth chart and perio chart, images,
billing, tasks, reports and setup. They are tried now, save by save, against a real [OpenPMS server](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API-Service)
with made-up patients, and that still finds faults. Some pages need operations that come with the next version of that server. What isn't there yet says so in
its place, and where the Windows app has it. There is no release and no way to install it.

![Wireframe of the appointment book, with invented patients](docs/images/wire-appointments.svg)

## In short

- **Everything the Windows app can do**, in the way of the web: addresses, tabs, back, one search, few windows on top of each other.
- **Easy for somebody who knows Open Dental:** the same modules, words, colors and main keys. The search knows the old menu paths.
- **Runs in the practice.** One program on the practice's own server, beside the [OpenPMS API](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API). No
  cloud, and nothing is sent to anybody.
- **Never touches the database.** Everything goes through the API, which checks each request.
- **Keeps nothing about patients in the browser:** no storage, no cache, no names in addresses.
- **Beside the Windows app**, on the same data, area by area.
- **Nothing to install on most computers.** Scanners and printers in the network are reached by the web server. Only a computer with an X-ray sensor
  needs a small helper program.
- **New features always come into both apps.**
- Rust on the server, React in the browser.

## Documents

| | |
|---|---|
| [Design](docs/design.md) | How it is built: sign-in, data, live changes, outages, images, paper, devices, security, speed, tests |
| [How it looks and works](docs/ui.md) | Navigation, search, pages and panels, appointment book, chart, keys, five everyday tasks old and new |
| [Web server](docs/web-server.md) | The contract between page and web server: addresses, session, errors, live changes |
| [Pages](docs/pages) | One file for each place: what the Windows app shows, checks, asks and saves there, and the page that takes its place |
| [Image viewer](docs/image-viewer.md) | X-rays at full depth: the rules for their grays, the form in which pixels are sent, what was measured |
| [Helper](docs/helper.md) | The small Windows program beside an X-ray sensor: what it does, and what happens when something fails |
| [Parity](docs/parity.md) | Every window and menu entry of the Windows app with its new place, size and phase; what the API still lacks |
| [Plan](docs/plan.md) | Phases, the first slice to click, working in parallel, the test at the end of each phase |
| [Obstacles](docs/obstacles.md) | What can go wrong, ways around it, and the small try-outs that come first |
| [Decisions](docs/decisions.md) | The choices with what speaks for and against them, and the owner's answers |

How it runs: a browser in the practice speaks to the **web server**, a program beside the OpenPMS server on the practice's own Linux computer. The web server holds
the session and speaks to the **API** with a certificate of its own. The API alone decides and alone reaches the **database**.

```mermaid
flowchart LR
  B["Browser<br/>any computer or tablet of the practice"] -->|"HTTPS"| W["Web server<br/>this repository"]
  H["Helper<br/>only beside an X-ray sensor"] --> W
  W -->|"TLS with a certificate on both sides"| A["OpenPMS API"]
  P["Open PMS for Windows"] -->|"TLS with a certificate on both sides"| A
  A --> D[("Database<br/>and images")]
```

Start with the design's [goals](docs/design.md#1-goals) and the [owner's answers](docs/decisions.md#the-owners-answers).

## Build and check

Rust 1.93 or later, Node.js 22.12 or later, Python 3. All commands: [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
cd web && npm ci --ignore-scripts && npm run check && cd ..
cargo run -p web-server        # http://127.0.0.1:8080
```

| Folder | What |
|---|---|
| `crates/` | The Rust programs and their parts: web server, API client, paper, scanning, helper |
| `web/` | The page |
| `docs/` | The documents above |
| `tools/` | Scripts in Python 3, nothing to install |

| | |
|---|---|
| `tools/inventory.py` | Reads the windows and menus from the source of the Windows app, and the operations from the API specification |
| `tools/parity.py` | Joins them with the judged places, writes the tables of the parity document, checks links and names of operations |
| `tools/places.py` | Writes the page's tables of places and old names from the parity tables |
| `tools/check_imports.py` | Checks that no module of the page imports from another |
| `tools/wireframes.py` | Draws the wireframes |

## License

[GNU Affero General Public License](LICENSE), version 3 or later (AGPL-3.0-or-later), as for the other repositories. [NOTICE](NOTICE) says what comes from
others. A weakness is reported privately: [SECURITY.md](SECURITY.md).

Open PMS - Dental is derived from Open Dental and is not affiliated with or endorsed by Open Dental Software, Inc.
