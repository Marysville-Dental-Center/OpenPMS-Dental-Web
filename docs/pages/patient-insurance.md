# Patient's insurance

Id `patient-insurance`, address `/patients/{PatNum}/insurance`, size L. Parts and words as in [ui.md](../ui.md); what is around it stands in [Family](family.md), a plan itself in
[Insurance plan](insurance-plan.md).

Read from the Windows app: the grid Insurance Plans and its buttons in `ControlFamily.cs`, and the windows `FormInsRemain`, `FormInsAdj`, `FormInsHistSetup`,
`FormInsEditPatLog`, `FormPlansForFamily`, `FormSubscriberSelect`, `FrmInsSelectSubscr`, `FrmInsPendingReview`, `FormDiscountPlanSubEdit`. The rules are functions in
`web/src/modules/family/insurance`, with their tests beside them.

## Contents

- [The page](#the-page)
- [Add insurance](#add-insurance)
- [Insurance remaining](#insurance-remaining)
- [Insurance history](#insurance-history)
- [Pending insurance](#pending-insurance)
- [Discount plan](#discount-plan)
- [The two lists](#the-two-lists)
- [As a panel elsewhere](#as-a-panel-elsewhere)
- [Operations](#operations)
- [Where it does something else](#where-it-does-something-else)

## The page

It reads what Family reads (`getFamilyModule`), and the amounts beside it (`getPatientInsuranceSummary`). When the amounts can't be read, the rest stands there all the same.

| The patient has | What stands there |
| --- | --- |
| One plan | Its card at the left; at the right what is left, the history, pending insurance, and when it was last verified |
| Two or more | The plans side by side in the patient's order, each with what is left and its history in its own card |
| A discount plan | A card with its facts, and how often it covers something |
| Only pending insurance | Its card with Review |
| Nothing | "No insurance." and the buttons |

- **Benefits** (`coverages.ts`): an amount or a percentage is a tile. How often, up to which age and waiting periods are sentences; All benefits shows them below. The words are
  those of [Family, part 1](family.md#1-what-it-shows).
- **What is left** is the API's `RemainingAfterPending`: what was paid and what is pending are taken off, as in the Windows app under Remaining.
- **Last verified** has a day for the eligibility and one for the benefits. "Now" writes today and needs `InsuranceVerification`.
- A coverage that was begun and never saved has a card with **Go on** and **Remove** instead: see [A new plan](insurance-plan.md#a-new-plan).
- Each card's `...` has its history and the changes of this coverage.

The buttons are those of Family's Insurance card and do the same there (`useInsurance.tsx`).

## Add insurance

One panel in place of four windows:

1. "Is this patient the subscriber?" No: the family without merged patients, or any other patient.
2. The subscriber's plans with carrier and group number. One that the patient has already and one that is gone can be read and not chosen.
3. Relationship, when the patient isn't the subscriber. It begins empty.
4. Order. The usual is after the other coverage; what comes behind it moves down.

**New plan** opens the page of the plan, and nothing is stored before [its first Save](insurance-plan.md#a-new-plan).

With one of the subscriber's plans Save first adds the coverage (`addPatientInsurance`) and then saves relationship and order (`saveInsPlanEdit`). When the second is refused, the coverage is taken back
(`cancelNewInsPlanEdit`), and the form stays as it was typed. When the answer is lost it may be complete, so it stays: Save once more goes on with the same coverage, and adds none. Just before the first step the page reads what the patient has, so that a plan that a colleague has added meanwhile isn't there twice.

## Insurance remaining

For each coverage: Annual Max, Ins Used, Pending, Remaining, Deductible, Ded Remain, and the family's maximum and deductible; what the plan has no amount for isn't
there. Below it how many services are left, and the **adjustments**: what was used elsewhere, such as with another dentist. Each has a date, Insurance Used and Deductible Used and
is changed where it stands. An empty date is allowed. Where a colleague has changed the same one, theirs is named, and the next save puts one's own in its place.

## Insurance history

The last two dates of each code group with Show In History, for what a plan pays only now and then (`history-dates.ts`). Only what was changed is sent. The save names no version, so the page reads the dates once more before it, and names a date that a colleague has changed too. A date of work that was completed here is
changed in the Chart, and the field says so. Two equal dates in one row and dates outside 1880 to 2100 are refused before anything is sent. Above the rows stands the sentence of the Windows app: where they come from, and that adding a date creates an Existing Other procedure. What the API could not
save comes back as a warning, and the panel stays open with it.

## Pending insurance

What a patient has entered on a form, and what it becomes (`pending.ts`).

- **Carrier**: those of the same name first, then those like it: one name contains the other, or both begin with the same word of three letters or more. Without one of the same name New
  carrier is chosen, which needs `CarrierCreate`.
- **Plan**: of that carrier those with the group number and the employer that were entered, without regard to dashes, spaces and capitals; or all. Without one, New plan.
- **Subscription**: the page says whether the subscriber has one for this plan already, or gets a new one with the ID that was entered.
- **Also for**: others of the family who have entered the same insurance.

Convert saves what was changed first. The subscriber ID loses its dashes and spaces. The relationship is Self exactly when the patient is the subscriber. All of it needs `InsPlanEdit`.

## Discount plan

The plan with its Discount Plan ID, fee schedule and adjustment type, Date Effective, Date Term, Subscriber Note, and the **plan's own** note, which everybody with this plan shares: it is sent only when it was changed and needs `InsPlanEdit`. Drop is one
question; when there is a subscriber note, its two answers say whether the note is kept as a commlog.

The save names no version of the patient's own part ([parity.md](../parity.md#operations-that-are-missing), F1), so the page reads what is stored just before it sends, as the Windows app does:

- A colleague has given the patient a plan meanwhile, or dropped the one on the screen: nothing is saved, and the page says so.
- They have changed it, or the plan's own note: nothing is sent yet, theirs is named, and what was typed stands on top of it for the next save.

Dropping a discount plan takes no version either. After the yes the page looks whether it is still the one that was asked about; one that a colleague has changed stays, and the page says so.

A patient has either insurance or a discount plan, never both. The button that can't be used says why.

## The two lists

- **Plans for family**: every plan that somebody in the family is the subscriber of, with Used By.
- **Changes of this coverage**: who changed what, from one day to another; the last month at first.

## As a panel elsewhere

`openPanel("patient-insurance", { PatNum })` opens Add insurance for a patient without insurance, otherwise Insurance remaining.

## Operations

| Operation | For |
| --- | --- |
| `getFamilyModule`, `getPatientInsuranceSummary` | The page |
| `getInsPlansToChoose`, `listInsPlans`, `listInsSubs` | Whose plans there are, with their groups |
| `addPatientInsurance`, `saveInsPlanEdit`, `cancelNewInsPlanEdit` | Add insurance; `saveInsPlanEdit` also for Last verified |
| `getInsPlanEdit` | Adjustments, Last verified |
| `createInsuranceAdjustment`, `updateClaimProc`, `deleteClaimProc` | Adjustments |
| `getProcedureInsuranceHistoryEdit`, `saveProcedureInsuranceHistory` | Insurance history |
| `getInsPending`, `updateInsPending`, `deleteInsPending`, `convertInsPending` | Pending insurance |
| `listDiscountPlans`, `listDiscountPlanSubs`, `saveDiscountPlanSub`, `dropDiscountPlanSub` | Discount plan |
| `listPatPlanChanges` | Changes of this coverage |

## Where it does something else

| Windows app | Here |
| --- | --- |
| A grid on its side with every benefit | A card for each plan: figures first, the rest on request |
| Add Insurance asks in up to four windows, one after the other | One panel; what was chosen can be changed until Save |
| Ordinal is set in the plan's window afterwards | Chosen with the plan |
| Insurance history is opened by a double click on a row of the grid | A button that says so |
| Dropping a discount plan asks twice | One question with three answers |

Request benefits leads to [Eligibility](eligibility.md). Nothing is asked before the button there.
