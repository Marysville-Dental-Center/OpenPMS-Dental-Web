# Shared devices (`devices`)

**Address** `/setup/devices?view={part}` · **size** M · **phase** 6 · [parity.md](../parity.md#setup)

The windows are `FrmFrontDeskDevices`, `FrmFrontDeskDeviceEdit`, `FrmFrontDeskEnroll`, `FormComputers` and `FormShutdown`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/devices`).

| Part | What it does |
|---|---|
| Devices | The tablets, what each is for, whether it is on, locked or revoked. A locked one is unlocked; a revoked one stops at once and is enrolled anew |
| New device | The tablet gets a code, which shows once and is typed there once |
| PINs (`pins`) | Who has one. The server makes a new one; it shows once, and the one before stops. Disabling one ends its sessions |
| Open sessions (`sessions`) | On shared devices; and which staff works on which computer. Programs of others are told to close, after a question; one's own can't be chosen |
| Computers (`computers`) | Those of the Windows app: reset the zoom, simple graphics, delete; and the database server |
| Settings (`settings`) | The [server's settings](setup-crm.md) for shared devices |

**Permissions:** Security Admin for devices, PINs and their sessions; Setup for the sessions of staff and for computers, Graphics Edit for
simple graphics. What somebody may not see isn't asked for.

**Operations:** `listFrontdeskDevices`, `getFrontdeskDevice`, `updateFrontdeskDevice`, `unlockFrontdeskDevice`, `revokeFrontdeskDevice`,
`createFrontdeskEnrollCode`, `listFrontdeskPins`, `assignFrontdeskPin`, `disableFrontdeskPin`, `listFrontdeskSessions`,
`listAuthSessions`, `closeWorkstationSessions`, `getComputer`, `deleteComputer`, `listComputerPrefs`, `resetComputerZoom`,
`simplifyComputerGraphics`, `getServerInfo`.

The [helpers](../helper.md) beside X-ray sensors come here when the page can use them.
