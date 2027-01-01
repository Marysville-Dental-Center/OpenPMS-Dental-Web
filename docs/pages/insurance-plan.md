# Insurance plan

Id `insurance-plan`, address `/insurance/plans/{PlanNum}`, size L. Parts and words as in [ui.md](../ui.md); the page it is mostly opened from is
[Patient's insurance](patient-insurance.md).

Read from the Windows app: `FormInsPlan`, `FrmInsPlanSelect`. The rules are functions in `web/src/modules/family/plan/draft.ts`, with their tests beside them.

## From where it is opened

| Address | What the page has |
| --- | --- |
| `?patplan={PatPlanNum}` | The plan, and the patient's coverage by it: subscriber, ID, dates, relationship, order |
| `?sub={InsSubNum}` | The plan and a subscription, from Plans for family; nobody's coverage |
| nothing | Only the plan |

Only numbers stand in the address.

## What it shows

At the left the sections, in the middle the chosen one, at the right the patient. On a narrow screen they stand one below the other.

| Section | Content |
| --- | --- |
| Plan | Employer, type, group, note; the carrier with its electronic ID and address |
| Fee schedules | The plan's own, co-pays or fixed benefits, out of network or Blue Book, amounts per visit |
| Other Ins Info | How claims are made: form, COB rule, filing code, exclusions, write-offs |
| Ortho | Only when the practice uses it (`OrthoEnabled`) |
| Subscribers | Who else is on the plan |

## What one can do

- **Save** sends only what was changed, in one request with the version that was read; the API says what follows from it. Everything it asks is asked here, and the save goes on with the answer.
- **Change Plan for all subscribers** or **Create new Plan if needed**: shows when others are on the plan, and begins as `InsurancePlansShared` has it. A plan of their own has its own address.
- **Plan Type**: going to a co-pay or capitation asks before the percentages are cleared, going to PPO Fixed Benefit before all are set to 100%.
- **Carrier**: typing offers those of the practice that begin so; one of them fills all the fields. Without "Carrier Create" one can only be picked.
- **Electronic ID** says below the field whose it is, or that no payer in the list has it.
- **Pick From List**: another plan of the practice instead of this one; who is covered and by which ID stays. **Blank Plan** begins an empty one. Nothing is stored before Save.
- **Edit** beside the patient: ID, dates, relationship, order, assignment, release. **Change** of the subscriber is refused while there are claims, unless the practice allows it always (`SubscriberAllowChangeAlways`).
- **Drop** ends the coverage and keeps the plan. **Delete** takes the subscription when others are on the plan, else the plan. Both ask, and lead back to the patient's insurance.

If a colleague has changed the plan meanwhile, the save is refused. The form then has what is stored now, with what was typed on top, and says so.

## A new plan

Add insurance makes it and opens its page, which begins as the practice wants new plans: `InsDefaultPPOpercent`, `InsDefaultCobRule`, `InsDefaultShowUCRonClaims`, `InsDefaultAssignBen`, `DefaultClaimForm`. Who leaves the
page without saving gets told that it was taken back, as with Cancel in the Windows app.

Without "Insurance Plan Edit" the plan can be read, and the patient's part and the subscriber's can still be saved.

## Operations

`getInsPlanEdit`, `saveInsPlanEdit`, `addPatientInsurance`, `cancelNewInsPlanEdit`, `listInsPlansShown`, `listInsPlanSubscribers`, `getInsSubUse`, and for dropping and deleting `getPatPlan`, `deletePatPlan`, `getInsSub`,
`deleteInsSub`, `getInsPlan`, `deleteInsPlan`.

## Not here yet

Benefits, Subst Codes, Audit Trail, benefit notes, Label, Request benefits (with `eligibility`), the import from other programs, and the fields for Canada.

## Where it does something else

| Windows app | Here |
| --- | --- |
| One window with everything | Sections, and the patient always beside them |
| An unknown electronic ID is asked about while saving | Said below the field |
| Drop goes at once | One question |
| The list of plans is a window over the window | It takes the place of the form until one is chosen |
