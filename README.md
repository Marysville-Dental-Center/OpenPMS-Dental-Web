# Open PMS - Dental for the web

The web app version of [Open PMS - Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental): schedule, patients, accounts, treatment plans, charts, images,
insurance, reports and setup, in a browser on any computer or tablet of the practice.

**Status (January 1, 2027): being built, in the open. Not yet for a practice.** Most places of the [plan](docs/parity.md#the-places) have their page. They are tried now, save
by save, against a real server with made-up patients, and that still finds faults. There is no release. [How it will be set up](packaging/INSTALL.md) is being tried.

![The appointment book of a full day: six operatories with their visits, and beside them the waiting room, the pinboard and the day in figures. All patients are invented.](docs/images/page-schedule.png)

| | |
|---|---|
| ![The chart of an invented patient: the tooth chart, entering treatment, and the progress notes](docs/images/page-chart.png) | ![The account of an invented family: the balances with their aging, and the entries of one patient](docs/images/page-account.png) |

## In short

- **Everything the Windows app can do,** in the way of the web, and easy for somebody who knows Open Dental: the same modules, words and colors.
- **Runs in the practice,** beside the Windows app and on the same data. No cloud, and nothing is sent to anybody.
- **Never touches the database.** Everything goes through the OpenPMS API, which checks each request.
- **Keeps nothing about patients in the browser.**
- **Nothing to install** on most computers. Only one with an X-ray sensor needs a small helper program.

```mermaid
flowchart LR
  B["Browser<br/>any computer or tablet"] -->|"HTTPS"| W["Web server<br/>this repository"]
  H["Helper<br/>beside an X-ray sensor"] --> W
  W -->|"TLS, a certificate on both sides"| A["OpenPMS API"]
  P["Open PMS for Windows"] -->|"TLS, a certificate on both sides"| A
  A --> D[("Database<br/>and images")]
```

## The four repositories

| | |
|---|---|
| [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) | The program for Windows, and the database's tables |
| [OpenPMS-Dental-API-Service](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API-Service) | The practice's server: the one way to the database |
| [OpenPMS-Dental-API](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API) | The specification that both follow |
| **OpenPMS-Dental-Web** | The web app: a web server in Rust, and a page in React |

## Build and try

Rust 1.93 or later, Node.js 22.12 or later. All commands, the folders and the checks: [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
cd web && npm ci --ignore-scripts && npm run check && cd ..
cargo run -p web-server        # http://127.0.0.1:8080
```

## Documents

- [Design](docs/design.md): how it is built, and its [goals](docs/design.md#1-goals)
- [How it looks and works](docs/ui.md): navigation, search, pages, keys
- [Plan](docs/plan.md) and [parity](docs/parity.md): what comes when, and every window of the Windows app with its new place
- [Web server](docs/web-server.md) and [helper](docs/helper.md)
- [Decisions](docs/decisions.md), with the owner's answers
- [Pages](docs/pages): one file for each place. [Image viewer](docs/image-viewer.md): X-rays at full depth. [Obstacles](docs/obstacles.md): what can go wrong

## License

[AGPL-3.0-or-later](LICENSE). [NOTICE](NOTICE) says what comes from others. A weakness is reported privately: [SECURITY.md](SECURITY.md).
Open PMS - Dental is derived from Open Dental and is not affiliated with or endorsed by Open Dental Software, Inc.
