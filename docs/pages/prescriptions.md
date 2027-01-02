# Prescriptions (`prescriptions`, `erx`)

**Address** `/patients/{PatNum}/prescriptions`, and two panels that any page can open · **size** M · **phase** 3 · [parity.md](../parity.md#chart)

![A new prescription beside the list, with the warning that the patient is allergic to the drug](../images/page-prescriptions.png)

A patient's prescriptions: **Rx Manage**, **New Rx** and **Edit Rx**, the monitoring service, and the way to the electronic prescribing service. Words and parts as in [ui.md](../ui.md).

Read from the Windows app at 6db79b093, and compared with version 1.0.4: `FormRxManage`, `FormRxSelect`, `FormRxEdit`, `FormPharmacies`, `FormErx`, `Logic/RxAlertL`, `SheetFramework/SheetPrintingJob`, `WebBridges/PDMP`, and the
buttons of `ControlChart`.

**Status.** Built in `web/src/modules/prescriptions`. Not yet: a layout with a signature box, a picture of the patient or a field with a choice isn't printed here, and the page says so;
what is set up to happen by itself after a new prescription, where its condition is about the prescription (controlled, with instructions, needs a procedure). The templates and their alerts are made in [the setup of the chart](../parity.md#setup), the pharmacies in the lists.

| File | What |
|---|---|
| `rx.ts` | The fields, what a template fills in, who can prescribe, what the paper lacks, the words of an alert |
| `useRx.ts`, `words.ts` | One prescription with its saves; what to say when one is refused |
| `Prescriptions.tsx`, `Monitoring.tsx` | The list, and the card of the monitoring service |
| `RxPanel.tsx`, `DrugField.tsx`, `AuditTrail.tsx` | New Rx and Edit Rx |
| `sheet.ts`, `usePrinting.tsx` | Which layout, and the printer |
| `places.ts` | The places of the built-in layouts, for a server that has older ones. They are in `crates/web-server/src/papers/filled/prescriptions.json` |
| `ErxPanel.tsx`, `otherWindow.ts` | Electronic prescribing; another company's page in a window of its own |

## Opening it from another page

The page opens the patient's chart first, as the Chart module does.

| From | With | Shows |
|---|---|---|
| **New Rx** of the Chart | `openPanel("prescriptions", { PatNum })` | A new one beside the page. Nothing is stored before Save |
| A row of the progress notes | `openPanel("prescriptions", { PatNum, RxNum })` | That one |
| **eRx** of the Chart | `openPanel("erx", { PatNum })` | The way to the prescribing service |
| Pending Prescriptions, Refill Requests, Transaction Errors | `openPanel("erx", { PatNum, Page: "RefillsErrors" })` | The same, for the service's list |
| Rx Manage | `/patients/{PatNum}/prescriptions` | The list |

## The list

| | Rule | Read in |
|---|---|---|
| Columns | Date, Drug, Sig, Disp, Refills, Provider, Notes, Missing Info. The newest first | `FormRxManage:33–78` |
| **New:** Controlled | A mark beside the drug | |
| Never cut off | The drug with its strength, Sig, Disp and Refills: the row takes as many lines as they need, in every size. Notes open as in other lists | |
| Missing Info | Procedure, Days of Supply: when the practice wants a procedure on prescriptions (`RxHasProc`), the clinic too, and this one asks for it | `SheetPrinting.ValidateRxForSheet` |
| Open | Double click | `FormRxManage:80–92` |
| Print Selected | One on the layout for one, several together on the layout for several. Those without a provider are left out and named | `FormRxManage:95–156` |

## New Rx and Edit Rx

| Part | Rule | Read in |
|---|---|---|
| Drug | One's own words, or a template from the list below the field: **Controlled Only**, **Blank**. Each word is looked for in the name and in Disp | `FormRxSelect:40–60` |
| A template | Fills in all but its own notes, which are about the drug. Who empties the field Drug lets it go | `FormRxSelect:147–165` |
| Where the quality measures are on (`ShowFeatureEhr`) | No prescription without a template; Dosage Code; the provider is who is signed in, when that is one | `FormRxSelect:32–36`, `FormRxEdit:61–69` |
| Alerts | What the practice's list says about the drug and the patient's problems, allergies and medications. It shows at once and whole, and is asked about before anything is saved | `RxAlertL:10–128` |
| The patient's allergies | The active ones stand in the head of the panel, whole, with their reactions, also when none matches the drug; "No known allergies" where that was entered, and "Allergies not recorded" where nobody has asked. When they can't be read nothing is saved An allergy that waits on a form stands there too, by name and as one that is not in the chart yet. | In the Windows app they stand in the Chart behind the window |
| A drug with the name of an allergy | It is asked about before it is saved, beginning at No, whether it was typed or came from a template, and when a stored one gets another drug. The allergies are read once more for it, so that one that a colleague has just entered counts. Names are compared word by word, with a short list of abbreviations, and RxNorm numbers where the lists have them: the rule is `allergies.ts`, its words are `allergy-words.json`, its cases `allergy-cases.json`, and the Windows app and the server's check read the same two. The best-known brands count as what is in them. **Related drugs** are asked about too: penicillins, cephalosporins, both with each other in softer words, macrolides, sulfa antibiotics, painkillers similar to aspirin, and opioids of the codeine kind. The groups stand in `allergy-words.json`; each counts once it is `approved`, which a dentist decides. Celecoxib, acetaminophen, tramadol, tetracyclines and clindamycin are left out on purpose, and the panel says that any other relation is left to the person. Nothing ever says that a drug is safe | `FormRxSelect:145` looks only at the list's alerts, and `FormRxEdit:278` saves a typed drug without a question |
| A stored prescription on paper | The same question before it is printed, alone or with Print Selected, and before the patient's instructions, as an allergy may have been entered since. Of several the ones that it is about are named, and No prints none. It is asked once for the same drug and the same allergies as long as the panel or the page is open | `FormRxEdit`, `FormRxManage:95` print without a look at the allergies |
| A server that asks too | With `AllergyAsked` the server compares the drug as well, and asks about what nobody has read here (`rx_allergy`, beginning at No): at the save, and before the paper, the patient's instructions too (`printRxPats` with `CheckOnly`). Of several those with other allergies are asked about by themselves, as what was read about one drug wasn't read about another. The page says which allergies and which alerts of the template a person has read and gone on with (`AllergiesSeen`, `RxAlertsSeen`), so that nobody is asked twice. An earlier server hears nothing of it | |
| “Other” allergies | The practice's alerts go by the names of its list, so none can warn of an allergy that the chart has as “Other”. They stand with the others in the patient's own words, each of which is compared, and it is asked about in any case before a drug is saved. In the sentence of an alert “Other” stands with those words too. | |
| Provider | Persons of the clinic; only those with a DEA number, where the practice wants that (`RxHideProvsWithoutDEA`). First oneself, else the patient's | `FormRxEdit:179–226` |
| Procedure | The planned ones, and those completed in the year before | `FormRxEdit:107–150` |
| Save and Print | It is saved, then printed. A controlled one that lacks its procedure or its days is saved and not printed | `FormRxEdit:400–448` |
| Under "…" | Pat Instr., Send Status, Audit Trail, Delete | `FormRxEdit:241–246`, `FormRxEdit:384–399` |
| Printed by an earlier version | **View** in place of Print | `FormRxEdit:71–80`, `FormRxEdit:452–461` |
| Who | New: `RxCreate`. Changing and deleting: `RxEdit` | `FormRxEdit:81–104` |

**What a colleague changes** shows by itself. Where one has typed something else in the same field, that stays, and the panel names the field.

**Controlled substances** are written as the others are. The DEA number is on the paper of a controlled one only; the API puts it there. The Windows app can have a printer of their own for
them; here one chooses the printer in the browser's window.

**After a new one** what the practice has set up to happen by itself is done (Automation, New Rx).

## On paper

The API fills the practice's layout (`fillSheet`), and the page draws it: texts, lines, frames, check marks and the practice's pictures. For one prescription it is the clinic's default, else the practice's
(`SheetsDefaultRx`), else the one that is built in. For several, and for the patient's instructions, it is the first of its kind. A text that is too long for its place is set
smaller. If the drug, the directions, the quantity or any other text has no room even then, the page names it and prints nothing; of a name or an address that has none it asks ([the rule](../web-server.md#papers)). On a sheet for several nothing that is prescribed leaves its place; where a signature would come on another paper than its drug, the page offers to print them one by one. What the page can't draw it names, and prints nothing then.

**A built-in layout has our places.** A server can have an older copy of it, with room for two lines of directions. Then the page puts each field where our own layout has it, with room for four lines; the texts
stay the server's. So does the Windows app from 1.0.5 on, and both give the same paper. Where a field has no partner in our layout, the whole sheet stays as it came, and so does a practice's own layout.

After the browser's window for printing the page asks **Did the prescription print?** Only with Yes it counts as printed (`printRxPats`).

## The monitoring service

The card is there where a program link `PDMP` or `Bamboo` is on. It says who looked last and when, which comes from the records of these looks.

- **Look up** asks the state's service once, at a click. Nothing is asked twice by itself, as each question is kept on record there.
- `PDMP` answers with the report, which opens in a window of its own. `Bamboo` answers with its scores first, and the report opens at a second click.
- The address of a report goes into that window and stays nowhere. When the browser opens no windows, the service isn't asked.

## Electronic prescribing

The service's page may not stand within this one, so it opens in a window of its own: **Open in Its Own Window**. The panel says whose page it is and for whom. Staff name the provider first for whom they
prescribe. With **Close** the API asks the service what is new (`refreshErx`), and the page says what came into the Chart and what still waits there.

Where the practice uses another service than DoseSpot, or its computers ask it themselves, the panel says that the Windows app is to be used.

## Operations

`listRxPats`, `getNewRxPatEdit`, `getRxPatEdit`, `createRxPat`, `updateRxPat`, `deleteRxPat`, `printRxPats`, `listRxDefs`, `listRxAlertMatches`, `getChartHealthHistory`, `listProviderClinics`, `getRecordAuditTrail`, `fillSheet`,
`getSheetDefWhole`, `getPracticeFile`, `requestPdmpReport`, `openPdmpReport`, `openErxPage`, `refreshErx`.

## Related

[chart.md](chart.md) · [medical.md](medical.md)
