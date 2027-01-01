# Eligibility

Id `eligibility`, address `/patients/{PatNum}/eligibility`, with `?patplan={PatPlanNum}` for one of several coverages, size M. Parts and words as in [ui.md](../ui.md).

Read from the Windows app 1.0.4: `FormEtrans270Edit`, `FormEtrans270EBraw`, `FormBenefitElectHistory`, `FormInsPlan` (Request, History), `X271`, `EB271`, `DTP271`, `X12HsdFrequency`, `BenefitImport`.

**Status.** 2027-01-01. Drawn, not built.

What the payer says about a patient's coverage: ask, read the answer, take lines of it over into the plan. Names, birth dates and member numbers stand on the page only: never in an address, a title or a log.

## What stands elsewhere

| What | Where |
| --- | --- |
| Whose coverage is due to be checked, who does it, marking it as verified; frequency limits that the server has read from payers by itself | [Insurance verification](insurance-verification.md) |
| Verified today, for one patient | Last verified, in [Patient's insurance](patient-insurance.md) |
| The plan with all its benefits, and dropping it | [Insurance plan](insurance-plan.md) |
| The whole message as it came, and its notes | [Transmission](claim-message.md) |
| Which clearinghouse is asked | [Setup of insurance](setup-insurance.md), Clearinghouses |

Request benefits on the plan's page and on Patient's insurance leads here. Opening either never asks a payer: only the button on this page does.

## The page

1. **The coverage**: carrier, subscriber, group number, electronic ID; a choice where the patient has several. **Request benefits**.
2. **The answer**: whom it is about, when it was asked, and whether it is an answer, an error of the payer in words, or still awaited.
3. **What it says**, in four parts:
   - **Coverage**: active or not, the dates of the plan, and whether the group number is the plan's.
   - **Left and used**: amounts remaining of maximum and deductible, for the person and the family. To be read only: the plan has no place for them.
   - **Benefits**: percentages, deductibles, maximums, limits, each with what the plan has now.
   - **Also said**: messages, addresses, and whatever can't be taken over, with the reason where there is one.
4. **Earlier requests** of this plan and subscriber, for everybody in the family, the newest first.

In network or out of network, and whether the payer sends the patient's or the insurance's percentage, are choices above the benefits. The second begins as the carrier is set up. Changing one of them takes the ticks away.

The raw text of a line opens with a click on it, each part with its meaning. The whole message is on Transmission.

## Taking benefits over

- Each line has a box. Nothing is ticked at the start. Select all takes those that differ from the plan.
- **Before** is what the plan has for the same thing: kind, category or code, person or family, period. **After** is the answer. The same on both sides: "As in the plan", no box.
- Where the plan has one such line, it takes the new value. Where it has none, the line is added. Where it has several, the line is added and the page says so. Nothing is ever removed.
- The subscriber's answer is the plan's. Of a dependent's answer the family's lines are the plan's, and the others are for this patient only. Those of somebody else in the family are taken over on that person's page, and the page leads there.
- A plan that others have too asks as the plan's page does: for all subscribers, or a plan of its own if needed.
- The dates are lines too, in the same way: the plan's end into the subscription, other dates into the subscriber's note, the last visits into the insurance history.
- Save writes the plan and the subscriber in one save, and the history's dates in a second. If only the first went through, the page says which are missing.

## Saves

| Save | Goes with |
| --- | --- |
| Take over: `saveInsPlanEdit` | The version of the plan at the first tick. Changed since: the page compares anew, keeps what is still true and says what changed |
| Dates of the history: `saveProcedureInsuranceHistory` with the answer's `EtransNum` | No version is taken: the dates are read once more before the save and compared with those at the first tick |
| Note: `updateEtransNote` | The version when typing began |
| Delete request and answer: `deleteEligibilityRequest` | The version about which the question was asked |
| Request: `requestEligibility` | Nothing to overwrite. Without an answer from the server it may have gone: the page reads the history before the button can be pressed again |

Taking over and Delete need `InsPlanEdit`.

## When there is no answer

| State | The page says |
| --- | --- |
| No clearinghouse for eligibility | Nobody can be asked yet: choose one in Setup > Insurance > Clearinghouses, set it as default for eligibility, and give the carrier its electronic ID |
| Something is missing for the request | The server's list, each with a way to where it is entered |
| The payer is slow | Asked at, still awaited; the answer comes into the history by itself |
| The payer refuses | Its reason and what it asks to do, in words |
| The connection failed | Nothing was recorded; ask again |
| An insurance category for E-benefits is missing | Which, and the way to Insurance Categories: until then lines can be read and not taken over |
| Canada | In the Windows app |

## Operations

`getFamilyModule`, `getInsPlanEdit`, `saveInsPlanEdit`, `getProcedureInsuranceHistoryEdit`, `saveProcedureInsuranceHistory`, `getEtransEdit`, `updateEtransNote`; new to the web app: `requestEligibility`, `listInsPlanBenefitRequests`, `deleteEligibilityRequest`.

`getEtransEdit` has the dates and the match of the group number (`BenefitAnswer`). The lines of benefits are in the message only: the page reads them from there, by the codes that the Windows app knows. What it makes of them is held by made-up answers in `web/src/modules/family/eligibility/cases.json`: plain data, so that the service can be held against the same ones.

## Where it does something else

| Windows app | Here |
| --- | --- |
| The answer opens with every line selected that can be imported | Nothing is ticked |
| An import only adds, and the old line stays beside the new one | The one line of the same thing takes the new value, shown before and after: two lines for one thing make estimates wrong |
| Percentages are cut: 0.29, 0.57 and 0.58 become 28, 56 and 57 | They are rounded: 29, 57 and 58. One that isn't whole, as 12.5, is shown and not taken over |
| A code that it doesn't know, and a pattern of how often that it has no words for, is left out or cut to what it knows | The line stands first as "Not read", with its raw text |
| Dates go into the note, the subscription and the history with the import | Each is a line to tick |
| A plan that has ended: drop it? | Says that it has ended, and leads to Drop on the plan's page |
| The benefits are saved with the plan's window | Saved here |

## Not here yet

Print, the page that some clearinghouses send beside the answer, and ClaimConnect's own eligibility window (`FormEligibilityResponseDisplay`).
