# Laser Labels (`laser-labels`)

**Address** `/reports/labels`, `/reports/labels?tab=birthdays` · **size** M · **phase** 6 · [parity.md](../parity.md#reports)

Sheets of address labels, thirty on each. The window of the Windows app (`FormRpLaserLabels`), read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports`, `labels.ts`, `LabelChoices.tsx`, `LabelSheet.tsx`).

## What the window does

| | Rule |
|---|---|
| Patient Labels | From one name to another, both included, as `Last, First Middle`. Without a name to end with there are none. By family it is one label with the guarantor's name and address. Only active patients, or some statuses; all providers, or some |
| Insurance Company Labels | One company as often as one wants, or all from one to another by name and address, hidden ones too. Capital letters make no difference |
| Birthday Labels | Who has a birthday from one day to another of the year, at first next month. The arrows go a month on; the last day of a month becomes the last day of the other |
| Custom Labels | What one types, each as often as one wants |
| Choose Label Start position | The first label that is still on the sheet. Those before it stay free, on the first sheet only |
| The paper | Three labels beside each other and ten below each other, each 2.75 by 1 inch, the first one half an inch from the left and three quarters from the top |
| Print | Enters in the audit trail that labels were printed |

Nothing is saved.

## Operations

`listPatientsForLabels`, by pages of 1,000; `getReferenceData` with `Carriers` and `Providers`; `logPrinting`. What is asked about patients stands in the body, and no name in the address.

## The page

- The choices stand at the left, and the sheet as it will be printed at the right. It follows the choices by itself.
- With more than one sheet one turns them; the start is chosen on the first.
- A name is typed, or taken from a patient whom one finds with the button beside it.
- `app/sheets` draws the paper, as it does prescriptions and routing slips. Long addresses stand in smaller letters.

## Other than in the Windows app

An empty line leaves no comma and no blank line on a label.
