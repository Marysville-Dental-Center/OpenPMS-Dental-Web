# Setup of the CRM (`setup-crm`)

**Address** `/setup/crm` · **size** M · **phase** 7 · [parity.md](../parity.md#setup)

The window is `FrmCrmSettings`, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/server-settings`).

| | Rule |
|---|---|
| What is there | The settings that the server keeps for the CRM: when a waiting contact turns amber and red, where people heard of the practice, emails and texts. The server's catalog says what each is, with its words, its limits and who may change it, so a new one shows by itself |
| Changing | What was changed is blue and says what it was. **Save** sends all of it together, and only that. What the server doesn't take is said at its setting |
| Set elsewhere | A value that comes from the practice's setup says where it is set. The server's own fixed values aren't shown |
| Lists of words | Typed in their lines and dragged into their order, which is the order in which they are offered |

**Permission:** Setup, or what the catalog names for a setting. Without it they can be read.

**Operations:** `getSettingsCatalog`, `getSettingValues`, `updateSettingValues` with the part `Comm`.

The same page serves other parts of the program (`PartSettings`).

## Other than in the Windows app

How often the inbox is read, and when reading pauses, fall away: the server tells the web page at once.
