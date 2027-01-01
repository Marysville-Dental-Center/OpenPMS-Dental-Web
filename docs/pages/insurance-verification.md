# Insurance verification (`insurance-verification`)

**Address** `/appointments/insurance-verification`, with `?list= user= status= filing= carriers= clinics= regions=` and the days that were typed · **size** M · **seen in** phase 2, **complete in** phase 5 ·
[parity.md](../parity.md#appointments)

**Status.** 2027-01-01. Built, but for what stands [at the end](#what-is-missing).

Whose coverage and benefits must be checked before the visit, who does it, and how far it is. Files as [with the book](schedule.md#where-the-rules-were-read).

## What it shows

| | Rule | Read in |
|---|---|---|
| Three lists | **To verify**, for one person or all; **past due**, visits already over; **to assign**, standard and Medicaid apart | `FormInsVerificationList:375–380`, `FormInsVerificationList:448–458` |
| What is due | Visits in so many days ahead, whose plan's benefits, or whose patient's eligibility, weren't verified for so many days. Each of these numbers once for standard and once for Medicaid plans. They come from the setup and can be changed for the moment; "at least so many days ahead" as well | `FormInsVerificationList:84–92`, `FormInsVerificationList:339–372` |
| Filters | Person (one's own with `InsVerifyDefaultToCurrentUser`), status, carriers, clinics, regions | `FormInsVerificationList:69`, `FormInsVerificationList:192–292`, `FormInsVerificationList:981–1001` |
| Left out by setting | Eligibility of a plan marked as no insurance, patient clones | `FormInsVerificationList:387–388` |
| Columns | Type (patient, insurance or both), clinic, patient, visit, carrier, last verified, status, date of the status, assigned to | `FormInsVerificationList:483–503` |
| Beside it | Of the row selected: subscriber and ID, birth dates, group, employer, carrier's phone, the plan's note, and the note of the status | `FormInsVerificationList:771` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Mark eligibility, benefits or both as verified | Asked. Today's date, or the visit's year where the practice dates ahead; person, status and note go into the history and are empty again | `FormInsVerificationList:542–616` |
| Assign | One or several rows to a person, with a note; or to nobody, after a question | `FormInsVerificationList:789–806`, `FormInsVerificationList:1116–1121` |
| Set a status | The practice's own list | `FormInsVerificationList:1103–1113` |
| Open the plan | Double click | `FormInsVerificationList:671–720` |
| Go to Patient | Right-click | `FormInsVerificationList:633` |
| Assignments more than 30 days old | Are taken off when the list opens, unless a visit is near | `FormInsVerificationList.Reads:28–38` |

## Operations

`listInsVerifyWorklist` (`PastDue`, `Filing`, `UserNum`, `DefNum`, `CarrierNums`, `Regions`), `assignInsVerifies`, `verifyInsVerify` with `AptNum`, `clearExpiredInsVerifies`, `listInsVerifyHists`. What the
server has read from the payer by itself: `listWorkflowFrequencyChecks`, `readWorkflowFrequencyCheck`. Rights: `InsPlanVerifyList` for the list, `InsuranceVerification` to change something.

## The page

Four parts of one list: **Mine**, **All**, **Past due** and **To assign**. It opens with Mine where the setup says **Insurance Verification List defaults to the current user**. Above it stand the days of the visits.

| Old | New |
|---|---|
| Verification List with Current and Past Due, For User | The parts Mine, All and Past due; in the last two the filter **Assigned to** |
| Assign Standard Verification, Assign Medicaid Verification | **To assign**, with the filter **Plans**. A column says which plan is which, where the practice has filing codes of Medicaid |
| Verification Filters: status, carriers, regions and clinics, and the days | **All filters**. They count with OK, and the button says how many are on |
| Columns | The same, with the status in its color. Status Date and Note show when somebody asks for them at the head of a column |
| What stands beside the list, with its buttons | The same for the one row that is marked. What is masked shows on request, with the permission, and the server notes it |
| Mark Patient Eligibility Verified, Mark Ins Benefits Verified, Verify Both | **Verified**: with both due it asks which |
| Assign to User, Set Verify Status to | In the bar for the marked rows, and by a right click, in all four parts |
| The box for a note, and the question for one after each status | **Status and note**: whom, status and note together, for one row or for all that are marked. What isn't changed isn't sent |
| Double click | The same, or Enter: the patient's insurance, or the plan where only its benefits are due |
| Go to Patient | In the menu of the row |
| Refresh | Not needed: what somebody else changes shows by itself |

**Verified.** It asks, as before. Both are two saves, as in the window. If the second one fails, the page says which one is done, and the row stays with what is left. The visit goes along, and days that were typed, so
that the history has the hours there were to do it.

**The days** come from the setup and aren't sent, so the server takes its own. Only what somebody types goes along. It stands in the address as numbers and lasts as long as that.

**When an answer is lost**, the page is closed until an answer is there, and only the very same can go again. Who leaves instead is warned, and the list is read anew.

**New:** the history of a coverage and its plan, in the menu of the row; and where the server reads from the payers by itself, when it did, what it found about limits, and **Read again**.

**Tablet:** visit, patient, carrier, what is due and status. What stands beside the list comes below it. **Phone:** not made for it.

## Differs from the window, on purpose

| What | Why |
|---|---|
| The list is in the order of the visits, and not by type and clinic first | The next visit is the first to call for. A click on a head sorts by anything else |
| Assigning a user doesn't replace the note | The window wrote its note box over every note, also when it was empty |
| A status can be set without the question for a note | The note has its own button |
| How many there are shows only for the part that is open | Each part is a question of its own to the server |

## What is missing

| What | Why |
|---|---|
| The call button beside the carrier's phone | Calls from the page come with the phone system |

## Related

[schedule.md](schedule.md) · [family.md](family.md)
