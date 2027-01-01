# Medical labs (`labs`)

**Address** `/patients/{PatNum}/labs`, `?view=reports` for the reports, and `?view=all` for those of all patients · **size** M · **phase** 7 · [parity.md](../parity.md#chart)

Tests of a medical laboratory: what was ordered, and what came back. Not the dental laboratory's work, which is in [Lab Cases](lab-cases.md). Words and parts as in [ui.md](../ui.md).

Read from the Windows app at 6db79b093, and compared with version 1.0.4: `FormEhrLabOrders`, `FormEhrLabOrderEdit2014`, `FormEhrLabResultEdit2014`, `FormEhrLabNoteEdit`, `FormEhrLabSpecimenEdit`, `FormEhrLabImageEdit`,
`FormEhrLabOrderImport`, `FormEhrLabPanels`, `FormEhrLabPanelEdit`, `FormMedLabs`, `FormMedLabEdit`, `FormMedLabPatSelect`, `FormMedLabResultHist`, `FormMedLabHL7MsgText`, and the rules in `EhrLabs`,
`EhrLabResults`, `MedLabResults`, `MedLabPatientCheck`.

**Status.** Built in `web/src/modules/labs`. Not yet, and marked "In the Windows app": Import (L2) and Create PDF (L3), see [parity.md](../parity.md#operations-that-are-missing). Not there at all: the
reference links of a result (Infobutton), and the test messages to Public Health.

| File | What |
|---|---|
| `results.ts`, `codes.data.ts` | Orders, reports and results in words, what is out of range, times as HL7 writes them; the codes |
| `Labs.tsx`, `OrderCard.tsx`, `ResultTable.tsx` | The page: the lists, and the results of the chosen order |
| `OrderPanel.tsx`, `ResultPanel.tsx`, `useOrder.ts` | Lab Order Edit, one result, and what is sent |
| `AllReports.tsx`, `reportColumns.tsx` | The reports of all patients, and the columns of both lists |
| `fields.tsx`, `fields.data.ts` | A time, a code to find, and the many fields that only a message needs |
| `ImagesPanel.tsx` | Which images belong to an order |
| `ReportPanel.tsx`, `Unattached.tsx` | A laboratory's report; those that belong to nobody |
| `rules.tsx`, `words.ts` | Decision support; what to say when a save is refused |

The page opens the patient's chart first, as the Chart module does.

## What is out of range

Its value is red, and **a word always says it as well**: High, Low, Panic High, Alert Low, Abnormal and so on. What is no matter of a range (Intermediate, Resistant, Positive) has a word without red. A flag that
the page doesn't know is shown as it came. The flags are the laboratory's; the page compares no value with its interval.

## Lab orders

| Part | Rule | Read in |
|---|---|---|
| The list | Date Time (of the last result, else when it was collected), Test Performed, Order Number, Results In, Provider. The newest first | `FormEhrLabOrders:23–54` |
| **New:** Results In | "4 results", "Waiting", "1 result, preliminary" in place of a number | |
| Results of 2011 | In the same list, and only to read | `FormEhrLabPanels:32–57` |
| Order number | The next one by itself, or a placer or filler number with its universal ID | `FormEhrLabOrderEdit2014:483–519` |
| Ordering provider | By the National Provider Identifier, else by the practice's own number | `FormEhrLabOrderEdit2014:543–568` |
| A result | The value depends on its type: a number, a structured number, a text, a date, a coded entry | `FormEhrLabResultEdit2014:469–505` |
| Numbers and codes | Folded: groups, other codes, name types, who assigned a number, the performing organization, the medical director | `FormEhrLabOrderEdit2014:608–700` |
| Notes | Can be added. Six characters mean something in a message and are left out | `FormEhrLabNoteEdit:54–73` |
| Images | Attached ones, or "Waiting for Images"; not both. Needs `ImagingModule` to see them | `FormEhrLabImageEdit:162–180` |
| View Parent | The order from which this one came, only to read | `FormEhrLabOrderEdit2014:466–482` |
| Delete | Asked. The images stay with the patient | `FormEhrLabOrderEdit2014:448–465` |
| Decision support | The practice's rules about the results that are new or changed show before the save | [medical.md](medical.md) |

A result is stored with its order: **Take over** brings it into the order, and **Save** stores both. Every result, note and specimen goes along by its number, as one that is left out is deleted.

## Lab reports

What a laboratory sent, one line for each specimen. It opens beside the list and is only to read.

| Part | Rule | Read in |
|---|---|---|
| The list | Reported, entered, status, provider, specimen, tests. Preliminary when any part is | `FormMedLabs:112–190` |
| Results | Under the test that was ordered. What was never done isn't shown, as the laboratory asked | `FormMedLabEdit:123–209` |
| Lab | 01, 02: which of the laboratories below did it | `FormMedLabEdit:210–264` |
| Result History | What the same test said in the specimen's other reports | `FormMedLabResultHist:22–70` |
| Whose it is | When the message names another patient than the chart, it says so at the top | `FormMedLabEdit:278–310` |
| Patient | A report of nobody is attached; one in the wrong chart is moved, with its files. Nobody is proposed | `FormMedLabEdit:430–580` |
| Provider | For all orders of the specimen; asked | `FormMedLabEdit:328–357` |
| Show HL7 | The messages it came in | `FormMedLabHL7MsgText` |
| Delete | All orders, results and files of the specimen; asked | `FormMedLabEdit:600–625` |

**Reports that belong to nobody** are named at the foot of every patient's labs, with **Attach**.

**All Patients** lists the reports of everybody by the days on which they were reported, the last three months to begin with, by clinic, and with or without those that belong to nobody. Without a patient the page is this list. A practice whose
old messages were never read again is asked there to do it once, and is told what came of it (`FormMedLabs`).

## Operations

`listEhrLabs`, `getEhrLabWhole`, `saveEhrLab`, `deleteEhrLab`, `listEhrLabImages`, `setEhrLabImages`, `listDocuments`, `listLabPanels`, `listLabResults`, `listMedLabOrders`, `getMedLabReport`,
`getMedLabMessage`, `getMedLabResultHistory`, `moveMedLabsToPatient`, `reconcileMedLabs`, `setMedLabProvider`, `deleteMedLabReport`, `listLoincs`, `listSnomeds`, `listUcums`, `listOIDInternals`, `listCDSPermissions`,
`matchEhrTriggers`.

**Tablet:** the same. **Phone:** the table of results is scrolled sideways.

## Related

[chart.md](chart.md) · [medical.md](medical.md) · [lab-cases.md](lab-cases.md)
