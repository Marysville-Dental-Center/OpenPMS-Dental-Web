# Equipment (`equipment`)

**Address** `/equipment`, with `?show=purchased` or `sold`, `from` and `to` · **size** S · **phase** 6 · [parity.md](../parity.md#manage)

What the practice owns, for the property tax. The windows are `FormEquipment` and `FormEquipmentEdit`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/equipment`, but for what stands under [What is missing](#what-is-missing).

| What | Rule | Code |
|---|---|---|
| Who | Needs `EquipmentSetup`, as the button in Supply Inventory does | `EquipmentPage.tsx` |
| The list | By the day of purchase. **Purchased** and **Sold** go by that day, **All** by either of them; without days everything. Purchased has only the columns that go to the tax authority | `equipment.ts` |
| Search | Part of the serial number, the description or the location | `equipment.ts` |
| Total | New on the screen: the sum of the estimated values, which the Windows app prints | `EquipmentPage.tsx` |
| One piece | A description and the day of purchase are needed; a day ahead is asked about. **Generate** makes a serial number that nobody has; the API refuses one that is in use | `EquipmentPanel.tsx` |
| Delete | After a question, with `EquipmentDelete`, by the day on which it was entered | |

**Operations:** `listEquipments`, `getEquipment`, `createEquipment`, `updateEquipment`, `deleteEquipment`.

## On paper

The list as it stands, across, with the sum of the values (`FormEquipment:175`). The line in the audit trail goes first; without it nothing is printed.

## What is missing

| What | Why |
|---|---|
| Checking equipment out to somebody | The Windows app has the fields and no window for them |
