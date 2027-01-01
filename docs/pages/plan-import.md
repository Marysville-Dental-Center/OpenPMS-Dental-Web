# Import Ins Plans (`plan-import`)

**Address** `/insurance/plan-import` · **size** M · **phase** 5 · [parity.md](../parity.md#manage)

Enrollment files (X12 834) of employers and payers. One chooses the file, sees its members, and then imports them. The windows are
`FormEtrans834Import` and `FormEtrans834Preview`.

## What it shows

| What | Rule | Read in |
|---|---|---|
| Choose File | One file, chosen or dropped. It is read on this computer and not sent anywhere as a file | The drawing |
| A file that is none | "is not in X12 format", or "is in X12 format, but it is not an 834 document" | `X12object`, `X834` |
| A row | One coverage of one member; a member without one has a row too | `FormEtrans834Preview` |
| PatNum | The patient with the same last name, first name and birth date, all three. "Multiple": several have them. "Unknown": nobody | `PatientFor834Import` |
| SSN | Only its last four digits | The drawing |

What the page understands of the file:

| Part | What it gives |
|---|---|
| Payer, its tax ID | The carrier |
| Member | Relation, SubscriberID, GroupNum, student status, day of death, release of information, Medicare part A or B |
| Name, contacts, address | The patient. A masked SSN is none. A mailing address stands before where one lives |
| Birth date, gender, marital status, race, language, school | The patient |
| Employer | Name, phone, address |
| Coverage | Its first and last day, and whether the file cancels it |

## What staff do

`InsPlanEdit` opens the page and imports.

| To do | Rule |
|---|---|
| Drop all existing patient plans | What a member has and the file doesn't name is dropped. It is asked about |
| Create new employers, create new patients | For those who are not known yet |
| Choose the patient | On a row, also with Enter or a double click: this member is that patient |
| Import | Asks with how many members, how many new patients, and how many are skipped. Then one member after the other |

The three choices are kept for the next file.

What happens to a member:

| Case | What the page does |
|---|---|
| The file doesn't name the payer | Skipped, and it says so |
| Several patients fit, or nobody and none is to be created | Skipped |
| The patient is there | Changes what the file says. What it leaves out stays |
| The e-mail address belongs to another patient | The rest is saved without it, and it is counted |
| The file contradicts the patient's plan | The insurance stays as it is. The patient stands in a list with what differs |
| The server refuses | The reason stands beside the name, and the next one is tried |
| The server doesn't answer | The import waits under a question, and its button sends the same save again, which is done once. Who leaves instead finds the member in the list, as one that may be saved in part |

Who was not imported stays in the list, so that it can be tried again. A second click does nothing while the first is under way.

## Operations

| For | Operation |
|---|---|
| Who the members are, before the list and once more before the import | `searchPatients` |
| The patient | `getPatient`, `updatePatient`, `createPatient`, `replacePatientRaces` |
| The employer | `listEmployers`, `createEmployer` |
| Carrier, plan, subscription and coverage | `importInsPlanMember` |
| The three choices | `savePreferences` |

**Differs from the window, on purpose**

| What | Why |
|---|---|
| No folder with its list of files (`Ins834ImportPath`), and no archive | One chooses the file |
| The file is not written again without those who were imported | They leave the list on the page |
| The question says how many | So that one sees it before |

**Keys:** arrows move, Enter chooses the patient.

**Tablet:** name, birth date, patient, first day, payer. **Phone:** looking only.

## Related

[billing-home.md](billing-home.md), [card-transactions.md](card-transactions.md)
