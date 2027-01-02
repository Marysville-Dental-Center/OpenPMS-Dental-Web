# Insurance plan

Id `insurance-plan`, address `/insurance/plans/{PlanNum}`, size L. Parts and words as in [ui.md](../ui.md); the page it is mostly opened from is
[Patient's insurance](patient-insurance.md).

Read from the Windows app: `FormInsPlan`, `FrmInsPlanSelect`, and for the benefits `FormInsBenefits`. The rules are functions in `web/src/modules/family/plan/draft.ts`, with their tests beside them.

## From where it is opened

| Address | What the page has |
| --- | --- |
| `?patplan={PatPlanNum}` | The plan, and the patient's coverage by it: subscriber, ID, dates, relationship, order |
| `?patplan={PatPlanNum}&from=verification` | The same, opened from [Insurance Verification](insurance-verification.md). It makes a difference only where the other program has the families ([family.md](family.md)): from there it is saved, from the patient it is only shown |
| `?sub={InsSubNum}` | The plan and a subscription, from Plans for family; nobody's coverage |
| nothing | Only the plan |

Only numbers stand in the address, and the word of where it was opened.

## What it shows

At the left the sections, in the middle the chosen one, at the right the patient. On a narrow screen they stand one below the other.

| Section | Content |
| --- | --- |
| Plan | The plan's ID, employer, type, group, note, and the Trojan ID where the practice uses Trojan; the carrier with its electronic ID and address |
| Benefits | See below; they take the place of the patient's cards too |
| Fee schedules | The plan's own, co-pays or fixed benefits, out of network or Blue Book, amounts per visit |
| Other Ins Info | How claims are made: form, COB rule, filing code, exclusions, write-offs; what each choice does stands below |
| Ortho | Only when the practice uses it (`OrthoEnabled`) |
| Subst Codes | The codes that are paid as a cheaper one. What the practice has for every plan stands there too; a change of it is this plan's own from then on |
| Subscribers | Who else is on the plan |
| Audit Trail | The changes of the last month, or of other days. A deleted benefit is one line with its fields below. Logs from before version 17.3.22 have no description, and a line says so |

## What one can do

- **Save** sends only what was changed, in one request with the version that was read; the API says what follows from it. Everything it asks is asked here, and the save goes on with the answer.
- **Change Plan for all subscribers** or **Create new Plan if needed**: shows when others are on the plan, and begins as `InsurancePlansShared` has it. A plan of their own has its own address. A save for all can take minutes, as the estimates of everybody on the plan are made anew: after a moment the page says so.
- **Plan Type**: going to a co-pay or capitation asks before the percentages are cleared, going to PPO Fixed Benefit before all are set to 100%.
- **Carrier**: typing offers those of the practice that begin so; one of them fills all the fields. Without "Carrier Create" or "Carrier Edit" one can only be picked, and the card names what is missing.
- **PPO Fixed Benefit** and a fee schedule of fixed benefits go together: one without the other is refused before anything is sent, in the words of the Windows app. What the plan has stands in the list in any case.
- **Electronic ID** says below the field whose it is, or that no payer in the list has it.
- **Request benefits** leads to [Eligibility](eligibility.md) of the patient, with this coverage chosen; unsaved changes are asked about first. It is off without a coverage, and for new insurance until it is saved.
- **Pick From List**: another plan of the practice instead of this one; who is covered and by which ID stays. **Blank Plan** begins an empty one. Nothing is stored before Save.
  The list is asked for by employer, carrier, group and plan ID (`PlanNumHas`), and by Trojan ID where the practice uses Trojan. It comes by employer or by carrier (`OrderBy`), all its pages in that order, until somebody sorts by a column. With **Show Hidden** a column says which ones are hidden.
- **Edit** beside the patient: ID, dates, relationship, order, assignment, release. **Change** of the subscriber is refused while there are claims, unless the practice allows it always (`SubscriberAllowChangeAlways`). It offers the subscriber's family, and under **More patients** anybody.
- **Drop** ends the coverage and keeps the plan. Opened from a payer's answer that says the plan has ended (`ended=1`), the page then asks "Would you like to add a popup to collect new insurance information from patient?", and opens Popups with one begun. **Delete** takes the subscription when others are on the plan, else the plan. Both ask, and lead back to the patient's insurance. Both go with the version that was there when one was asked: what a colleague has changed since then is not taken along.

If a colleague has changed the plan meanwhile, the save is refused. The form then has what is stored now, with what was typed on top, and says so. Benefits and substitution codes go row by row: what a colleague has added,
changed or deleted stays so, and only the rows that were typed into are one's own. Where both have changed the same, the page names it with what the other one has, before one's own goes in its place.

The carrier is not covered by the plan's version, and it is sent whole. So it is read again before a save that changes it, and a colleague's phone number or address stays where one typed something else.

**Whom a change is for.** Where nobody else was on the plan when it was read, the save says "a plan of their own if needed": somebody who came since is never changed without a word. After a save that made such a plan, or an
old address, the page goes to the plan that the coverage has now. A coverage that somebody else has put on another plan meanwhile isn't moved back: nothing is saved, and the page says so.

**After a lost answer** the same save once more is the same save. New insurance that may be saved is no longer taken back by leaving the page: it stays as it is, and a line says to look at it. Drop and Delete can be pressed again; what is
gone already counts as done.

**A plan with a billing type** may give it to the patient (`SetBillingType`). Then what the practice has set up to happen by itself for a new billing type runs, as in the Windows app.

## Benefits

Read from `FormInsBenefits`, `FormBenefitEdit` and `FormBenefitFrequencyEdit`; the rules are in `web/src/modules/family/plan/benefits.ts`. The list of benefits is the only thing that is kept: a box reads its
benefit from the list and writes into it, and an emptied box takes it away.

| Part | Content |
| --- | --- |
| Benefit Year | Calendar, or a service year with its first month; every yearly benefit follows it |
| Categories | The percentage of each, and the months to wait. **Quick %** sets one percentage for several |
| Amounts | Yearly maximum and deductibles, for one person and the family; orthodontics |
| Frequencies, Age Limits | A line for each code group that the practice shows there, and for each that is entered. A line without a number is none |
| Other Benefits | What has no box, as rows. A double click or Enter opens one beside the list with everything it can say; it goes into the plan with OK, and is stored with Save. Below the fields one line says in words what is typed (`benefit-line.ts`). **Delete all**, under `...`, asks and takes away what the list shows; it is gone with Save |

The benefit notes that an import leaves stand below. Without one, a note of another subscriber can be looked up and read.

**All rows** shows each benefit as a row. It is the only view when the boxes can't show the plan, and the page says why: two different benefits for one box, a limit for orthodontics that counts toward the yearly
maximum, or categories that the practice doesn't have. Benefits of code groups that were retired don't show and are kept.

Whether a limit counts toward the yearly maximum is chosen with the limit. A new one counts toward it, as in the Windows app, and a patient's own begins as the plan's. Not decided is one on codes that the category General
doesn't have, such as orthodontics, which most plans keep apart.

Drop and Delete go with the version of what stands on the screen (`deleting.ts`). Where a colleague has changed it since, nothing is deleted: the page says what is different, and the next Drop is about that.

## A new plan

Add insurance opens its page, `/insurance/plans/new?patient=…&subscriber=…&relation=…&order=…`, and **nothing is stored before the first Save** (`plan/fresh.ts`). So a page that is loaded anew, closed or left leaves nothing with the
patient. In the Windows app the empty plan is written before its window opens and deleted with Cancel. The page begins with the same: the percentages of the categories (`DefaultPercent`), no deductible for diagnostic and preventive
work, the subscriber's employer and Medicaid ID, and what the practice wants of new plans: `InsDefaultPPOpercent`, `InsDefaultCobRule`, `InsDefaultShowUCRonClaims`, `InsDefaultAssignBen`, `DefaultClaimForm`. Insurance history,
adjustments, changes and the audit trail belong to what is stored, and open after the first Save.

Save makes the plan with the coverage (`addPatientInsurance`), fills it at once (`saveInsPlanEdit`) and goes to its own address. What is refused goes again at once (`cancelNewInsPlanEdit`), also before a question is asked, and what was
typed stays on the page. Only where no answer comes does it stay, as it may be saved: the next Save goes on with the same one.

**What was begun and never saved** is a coverage whose plan has no carrier: neither program saves one without. It can be left by a computer that stops between the two steps of a save, by an older version of this page, or stand there while
somebody fills in the window of the Windows app. It isn't called Primary; the patient's insurance, Family and Overview say "Not finished". **Go on** opens the page, whose Save finishes it. **Remove** asks, looks again whether somebody has
finished it meanwhile, and takes the coverage and the empty plan away. Nothing is removed by itself, as somebody may be at it.

The API takes back (`cancelNewInsPlanEdit`) only what the same user began, for a week, and as long as nothing refers to it. Any other goes the ordinary way, after a second question that says so: the coverage is dropped as with Drop
(`deletePatPlan`), and the plan is deleted as with Delete (`deleteInsPlan`). The plan stays where others are covered by it or "Insurance Plan Edit" is missing, and the question says that too. With claims, electronic transactions or payment
plans nothing goes: once the carrier is entered and saved, it is dropped as any other.

Without "Insurance Plan Edit" the plan can be read, and the patient's part and the subscriber's can still be saved.

## Operations

`getInsPlanEdit`, `saveInsPlanEdit`, `listAutomationsToRun`, `addPatientInsurance`, `cancelNewInsPlanEdit`, `listInsPlansShown`, `listInsPlanSubscribers`, `getInsSubUse`, and for dropping and deleting `getPatPlan`, `deletePatPlan`, `getInsSub`,
`deleteInsSub`, `getInsPlan`, `deleteInsPlan`, `listInsPlanChanges`, `getInsPlanBenefitNotes`; for a new plan also `getFamilyModule` and `getPatientFamily`.

## Not here yet

| What | Why |
| --- | --- |
| Trojan and IAP import | They read files and programs of the computer, which a browser can't |
| The fields for Canada | With the Canadian claims, phase 7 |
| What the estimate does today with a limit whose yearly maximum is not decided ("Today it counts toward the yearly maximum.") | The API doesn't say it, and the page doesn't work it out itself, as the estimate has its rules in one place |
| A starting month of the benefit year together with yearly benefits of both kinds | The save puts all yearly benefits into the plan's year, so the mixture can't come up |

## Where it does something else

| Windows app | Here |
| --- | --- |
| One window with everything | Sections, and the patient always beside them |
| An unknown electronic ID is asked about while saving | Said below the field |
| Drop goes at once | One question |
| A new plan is stored before its window opens | With the first Save |
| Search IDs opens one of two lists of payers | One search in both: the practice's payer IDs, and the clearinghouse's payers for who may see claims |
| Label prints the carrier's label at once | The patient's labels open, with the carriers among them |
| Ortho opens the patient's ortho setup | Ortho setup leads to Auto Ortho in the Account, where it is |
| Without "Carrier Edit" no other carrier can be chosen | One of the practice's can be picked: the API asks only "Insurance Plan Edit" for that |
| The benefits in a window of their own, saved with OK and then with the plan | A section, saved with the plan |
| The list of plans is a window over the window | It takes the place of the form until one is chosen |
