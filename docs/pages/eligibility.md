# Eligibility

Id `eligibility`, address `/patients/{PatNum}/eligibility`, with `?patplan={PatPlanNum}` for one of several coverages and `&from=verification` as [the plan](insurance-plan.md) has it, size M. Parts and words as in [ui.md](../ui.md).

Read from the Windows app 1.0.4: `FormEtrans270Edit`, `FormEtrans270EBraw`, `FormBenefitElectHistory`, `FormInsPlan` (Request, History), `X271`, `EB271`, `DTP271`, `X12HsdFrequency`, `BenefitImport`.

**Status.** 2027-01-01. Built. It was tried with made-up answers only, and its saves with a real server: no request has gone to a payer.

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

The raw text of a line opens with a click on it, each part with its meaning; the address of a page that the payer names there can be opened. **Print** prints all lines in the order of the answer, each with its note and what it would be in the plan, after the line in the audit trail (`BenefitRequest`). The group number of the answer stands in Coverage. The whole message is on Transmission.

## Taking benefits over

- **Change the benefit** opens the plan's form for it, and **Make a benefit** does so for a line that can't be taken over as it came. What is made there is taken over like any other line; for whom it is follows from the answer, as always. **As the payer says** takes it back, and so does another choice of network or percentage.
- Each line has a box. Nothing is ticked at the start. Select all takes those that differ from the plan and are clear: not where the answer says two values for one thing, and not where the plan has several lines for it or one that is nearly the same.
- **Before** is what the plan has for the same thing: kind, category or code, period, person or family, the plan's or the patient's own, and what is counted. All of it has to be alike; only no category and General are the same, as in the Windows app. A percentage for which the answer names no period, as is usual, is for the plan's line whatever its period, and that line keeps it: no estimate looks at the period of a percentage (`Benefits.GetPercent`), and of two for one category it takes the one that it meets first, so an added line would change nothing. A period that the answer does name has to match. Elsewhere, where just the period, the person or the count differs, both lines would stand, so the page names the one that is nearly the same. **After** is the answer. The same on both sides: "As in the plan", no box.
- Where the plan has one such line, it takes the new value. Where it has none, the line is added. Where it has several, the line is added and the page says so. Nothing is ever removed.
- "Excluded" and a percentage are two kinds of benefit, so an exclusion is added and the plan's percentage for the same work stays. An estimate goes by Excluded then and pays nothing, whatever the percentage (`Benefits.IsExcluded`). Before and After name both, and before one saves the line says in words that both stand in the plan then, that estimates take Excluded, and that the wrong one is deleted on the plan's page; Select all leaves it out. The same where the plan excludes the work and the answer has a percentage, and where the answer itself says both. An exclusion for all work says that it holds for the whole category General. Excluded also wins over a percentage for a part of its work, as for a single code or a smaller category, so the line names those percentages, or the wider exclusion, from the practice's code ranges (`CovSpans`, the code groups). Where the ranges can't be read or don't tell, it says nothing.
- The subscriber's answer is the plan's. Of a dependent's answer the family's lines are the plan's, and the others are for this patient only. Those of somebody else in the family are taken over on that person's page, and the page leads there.
- A plan that others have too asks as the plan's page does: for all subscribers, or a plan of its own if needed.
- Two lines of the answer for the same thing with different values: only one of them can be ticked.
- The dates are lines too, in the same way: the plan's end into the subscription, other dates into the subscriber's note, the last visits into the insurance history.
- Save writes the plan and the subscriber in one save, and the history's dates in a second. If only the first went through, the page says which are missing.

## Saves

| Save | Goes with |
| --- | --- |
| Take over: `saveInsPlanEdit` | The version of the plan at the first tick. Changed since: the page compares anew, keeps what is still true and says what changed |
| Dates of the history: `saveProcedureInsuranceHistory` with the answer's `EtransNum` | No version is taken: the dates are read once more before the save and compared with those at the first tick |
| Note: `updateEtransNote` | The version when typing began |
| Delete request and answer: `deleteEligibilityRequest` | The version about which the question was asked |
| Request: `requestEligibility` | Nothing to overwrite. Without an answer from the server it may have gone: the same question as with every other save, and a second try has the same key, so the payer is asked only once |

Taking over and Delete need `InsPlanEdit`.

## When there is no answer

| State | The page says |
| --- | --- |
| No clearinghouse for eligibility | Nobody can be asked yet: choose one in Setup > Insurance > Clearinghouses, set it as default for eligibility, and give the carrier its electronic ID |
| Something is missing for the request | The server's list, in its words. The plan is one click away |
| The payer is slow | Asked at, still awaited; the answer comes into the history by itself |
| The payer refuses | Its reason and what it asks to do, in words |
| The connection failed | Nothing was recorded; ask again |
| An insurance category for E-benefits is missing | Which, and the way to Insurance Categories: until then lines can be read and not taken over |
| Canada | In the Windows app |

## Operations

`getFamilyModule`, `getInsPlanEdit`, `saveInsPlanEdit`, `getProcedureInsuranceHistoryEdit`, `saveProcedureInsuranceHistory`, `getEtransEdit`, `updateEtransNote`, `logPrinting`; new to the web app: `requestEligibility`, `listInsPlanBenefitRequests`, `deleteEligibilityRequest`.

`getEtransEdit` has the dates and the match of the group number (`BenefitAnswer`). The lines of benefits are in the message only: the page reads them from there, by the codes that the Windows app knows. What it makes of them is held by made-up answers in `web/src/modules/family/eligibility/cases.json`: plain data, so that the service can be held against the same ones.

## Where it does something else

| Windows app | Here |
| --- | --- |
| The answer opens with every line selected that can be imported | Nothing is ticked |
| An import only adds, and the old line stays beside the new one | The one line of the same thing takes the new value, shown before and after: two lines for one thing make estimates wrong |
| Percentages are cut: 0.29, 0.57 and 0.58 become 28, 56 and 57 | They are rounded: 29, 57 and 58. One that isn't whole, as 12.5, is shown and not taken over |
| A code that it doesn't know is left out | The line stands first as "Not read", with its raw text |
| How often (`HSD`): the parts for days, another measure and a pattern (03, 04, 07, 08) are ignored | With one of them the line is "Not read": taken over without a part of its condition, the limit would say something else than the payer |
| Dates go into the note, the subscription and the history with the import | Each is a line to tick |
| The plan's benefits stand below the answer and can be changed there | Before shows them beside the line that is about the same; the others are on the plan's page, one click away |
| A Canadian request opens Edit Transaction | It opens Transmission from the list of requests, and the page shows the newest of the others |
| A plan that has ended: drop it? | Says that it has ended, and leads to Drop on the plan's page. Once it is dropped from there, the page asks whether to add a popup about new insurance, for everybody; the Windows app offers both only where the patient isn't the subscriber |
| The benefits are saved with the plan's window | Saved here |
| The clearinghouse is the one of the clinic one works in | The one of the patient's clinic |
| The raw text shows who it is | Names and the member number are never in it: they stand on the page. Birth date and SSN by the same permissions as elsewhere |

## Not here yet

| What | Why |
| --- | --- |
| The page that some clearinghouses send beside the answer | It is a web page of somebody else with its own scripts, and has to be shown apart from this one |
| ClaimConnect's own eligibility window (`FormEligibilityResponseDisplay`) | Another kind of answer than the 271, which the service doesn't give |
