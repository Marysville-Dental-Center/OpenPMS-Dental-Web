# Open PMS - Dental for the web

The web app version of [Open PMS - Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental), a practice management program for dental offices: schedule,
patients, accounts, treatment plans, charts, images, insurance, reports and setup, in a browser on any computer or tablet of the practice.

**Status: design.** There is no program here yet. The design and the plan are written and wait for the owner's reading (2026-12-31).

![Wireframe of the appointment book, with invented patients](docs/images/wire-appointments.svg)

## In short

- **Everything the Windows app can do**, in the way of the web: addresses, tabs, back, one search, few windows on top of each other.
- **Easy for somebody who knows Open Dental:** the same modules, words, colors and main keys. The search knows the old menu paths.
- **Runs in the practice.** One program on the practice's own server, beside the [OpenPMS API](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API). No
  cloud, and nothing is sent to anybody.
- **Never touches the database.** Everything goes through the API, which checks each request.
- **Beside the Windows app**, on the same data, area by area.
- Rust on the server, React in the browser.

## Documents

| | |
|---|---|
| [Design](docs/design.md) | How it is built: sign-in, data, live changes, outages, images, paper, devices, security, speed, tests |
| [How it looks and works](docs/ui.md) | Navigation, search, pages and panels, appointment book, chart, keys, five everyday tasks old and new |
| [Parity](docs/parity.md) | Every window and menu entry of the Windows app with its new place, size and phase; what the API still lacks |
| [Plan](docs/plan.md) | Phases, the first slice to click, working in parallel, the test with real people |
| [Obstacles](docs/obstacles.md) | What can go wrong, ways around it, and the small try-outs that come first |
| [Decisions](docs/decisions.md) | The choices with what speaks for and against them, and the questions for the owner |

Start with the design's [goals](docs/design.md#1-goals) and the [questions for the owner](docs/decisions.md#open-questions-for-the-owner).

## Tools

Python 3, nothing to install.

| | |
|---|---|
| `tools/inventory.py` | Reads the windows and menus from the source of the Windows app, and the operations from the API specification |
| `tools/parity.py` | Joins them with the judged places, writes the tables of the parity document, checks links and names of operations |
| `tools/wireframes.py` | Draws the wireframes |

## License

Not decided yet; the proposal is AGPL-3.0-or-later, as for the other repositories ([decisions](docs/decisions.md#21-license)). Until then no
license is given.

Open PMS - Dental is derived from Open Dental and is not affiliated with or endorsed by Open Dental Software, Inc.
