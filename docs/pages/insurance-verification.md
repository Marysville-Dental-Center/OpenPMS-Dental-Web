# Insurance verification (`insurance-verification`)

**Address** `/appointments/insurance-verification?list=…` · **size** M · **seen in** phase 2, **complete in** phase 5 · [parity.md](../parity.md#appointments)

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

```
┌ Insurance verification   [Mine 7 | All 31 | Past due 2 | To assign 12]    Next 7 days ▾  Carrier ▾  Status ▾ ┐
├ ☐ │ Visit │ Patient │ Carrier │ What is due │ Last verified │ Status │ Assigned to ┤ Panel: the plan, the    │
│ …                                                                                    │ carrier's phone, note,  │
│                                                                                      │ [Eligibility ✓] [Benefits ✓] │
```

- Standard and Medicaid aren't two lists but a mark and a filter; the days for each stay in Setup.
- **Assign** and **Status** work for the rows ticked, in all lists.
- **New:** a row says what the server already read from the payer, and when, so that only the rest is called.

**Used** daily by whoever prepares the next days; to assign weekly; past due and Medicaid by some practices only.

**Tablet:** visit, patient, carrier, what is due. **Phone:** not made for it.

**Missing:** nothing.

## Related

[schedule.md](schedule.md) · [family.md](family.md)
