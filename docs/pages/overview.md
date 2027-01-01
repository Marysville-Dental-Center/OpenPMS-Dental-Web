# Overview (`overview`)

**Address** `/patients/{PatNum}/overview` · **size** M · a page of its own in the web app: it takes the place of no window, and the seven modules keep their names beside it.

**Status.** 2027-01-01. Built: what the page reads, what each card says, finishing a task with Undo, and their tests (`web/src/modules/overview`). Not built: what one sees. It waits for the
shared cards, tabs and the patient's header.

## What it shows

Where a patient opens: the next visit, the balance, the insurance, what happened last, what is to do, and the family. Each card loads by itself, and shows its own trouble with **Try again**,
its own empty line, or the permission that is missing. No card waits for another, but for the two things that hang on the next visit.

| Card | What | Empty |
|---|---|---|
| **Next visit** | The first scheduled visit from today on, also when its hour has passed: day and time, procedures, provider (the hygienist first at a hygiene visit), operatory. The practice's status, with the time where the practice has tied one to that status. Lab cases in the words of the book. The recall: due, scheduled, disabled | "No visit is scheduled", with how many unscheduled and planned ones wait, so that they are seen before another is made |
| **Balance** | The patient's own balance before insurance, large; the patient's part; what insurance is expected to pay and write off | $0.00 |
| **Insurance** | Each coverage in its order: carrier and group; what is left of the annual maximum after what was paid and what is pending, as "Remaining" in the Windows app; the deductible: "Met", what is left, or "None"; "Pending", "Ended" with its day. A discount plan. Nothing where the practice hides insurance (`EasyHideInsurance`) | "No insurance is entered" |
| **Recent activity** | The last 12 months, the newest first; what has a time stands before the rest of its day. All, Notes, Messages, Money | "Nothing in the last 12 months" |
| **To do** | Forms that are due, by the API's rules (`listFormsDue`), for the next visit too. Open tasks about the patient, the oldest first, reminders for later days at the end | "Nothing to do" |
| **Family** | Everybody else in the family: name, age, guarantor, "due for recall" from the due day on as long as nothing is scheduled. The family's balance together | "Nobody else in this family" |

**Recent activity** is made of

| | From | Filter |
|---|---|---|
| Visits that were completed or broken; Arrived, Seated, Dismissed of the next visit; patient notes | `getPatientAppointments`, `getAppointment` | All; patient notes: Notes |
| The work of a day by one provider, in one line with its teeth; "Progress note signed" when every note of it is | `getAccountModule` | Notes |
| Commlogs: how, which way, type, first line, who wrote it | `listCommlogs` | By phone, text, mail, fax: Messages; the others: Notes |
| E-mails and forms, but for e-mails that are hidden in the account's communications log | `getAccountModule` | Messages; forms: All |
| Claims on the day they were sent, payments, insurance payments, adjustments, statements, payment plans. Transfers of income aren't shown | `getAccountModule` | Money |

Names, teeth and words follow the practice's lists and preferences (`InsWriteoffDescript`, `UseInternationalToothNumbers`, `AppointmentTimeArrivedTrigger` and its two neighbors).

## Operations

| Read | For | Permission, any one of them | Read again after |
|---|---|---|---|
| `getPatientAppointments` | Next visit, Family, Recent activity | | Its own events |
| `getAppointment`, `listLabCases` of the next visit | Status, lab | `AppointmentsModule`, `ChartModule`; lab also `TPModule` | As the visits; `labcase.*` |
| `getAccountModule` with `CommLog`, `Insurance`, `Signatures`, from 12 months ago | Balance, Recent activity, the discount plan | `AccountModule` | Its own events |
| `getFamilyModule` with `DiscountPlan`, only for who may not see the account | The discount plan | `FamilyModule` | Its own events |
| `getPatientInsuranceSummary` | Insurance | `FamilyModule`, `TPModule`, `ClaimView`, `AccountModule` | As the treatment plan |
| `listCommlogs` | Recent activity | `FamilyModule`, `ChartModule`, `AccountModule`, `AppointmentsModule`, `TPModule` | As the account |
| `listFormsDue` | To do | `FamilyModule`, `EFormEdit` | `eform.*`, `form.*`, `sheet.*` |
| `listTasks` | To do | | `task.created`, `task.updated`, `task.deleted` |

- **The page needs `AccountModule` or `FamilyModule`.** Without both it names them and reads nothing of the patient.
- **Entering the page opens the patient, once.** `getAccountModule` enters it in the audit trail, or `getFamilyModule` for who may not see the account. All other reads are beside it.
- **A missing permission** is known before the request, so none is sent. What the API refuses all the same isn't shown either, also when it was there a moment ago.
- **Nobody is shown** either for an archived patient without `ArchivedPatientSelect`, a deleted one, or a number that is no patient's.
- **A task is done** with one click: `finishTask`, and **Undo** with `reopenTask`. A repeating reminder has no Undo, as its next one is made at once. The API decides who may finish one that is read only.

## Decided

| | |
|---|---|
| The page adds up one amount | What insurance is expected to pay for this patient, from `InsEstimates` of the account; the API gives the sum for the family only. It is only shown. Where balance, pending and the patient's part don't come out, the card says so and leads to Account |
| Forms have no box to tick | A form is done when it is filled, not when somebody ticks it. It is a link; only tasks have a box |
| No payment or note is shown twice | Commlogs come from the commlog, which knows the way and the author, and not from the account's list |
| 12 months | Older things are on the patient's own pages, which the last line leads to |

## One read for the page

`useOverview` in `reading.ts` gives the cards; everything else knows only those. With one read of the API for the page ([O1](../parity.md#operations-that-are-missing)) only this file changes.
What the page leaves out until then, as it would need a rule of its own or a request that isn't worth it:

| | Why |
|---|---|
| "Sign treatment plan" in To do | Which saved plan waits for a signature is a rule, and belongs to the API |
| "Checked with the payer" at Insurance | Which check counts is a rule |
| Preauthorizations in Recent activity | They are no entries of the account |
| Tasks that are about a visit of the patient | They are found only by the visit |
| Calls and texts of the phone system | They come with [Communication](../parity.md#family), which has their permissions |

## Related

[patient-appointments.md](patient-appointments.md) · [family.md](family.md) · [account.md](account.md)
