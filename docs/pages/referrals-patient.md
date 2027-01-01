# Referrals of a patient

Id `referrals-patient`, a panel beside the page one is at, size M; it has no address of its own. Parts and words as in [ui.md](../ui.md); the card it is opened from is in
[Family](family.md).

Read from the Windows app: `FrmReferralsPatient` and `FrmRefAttachEdit`. The rules are functions in `web/src/modules/family/referral/referral.ts`, with their tests beside them.

## What it shows

Who referred the patient and to whom the patient was referred, as a list in the practice's own order, and below it the one that is chosen, ready to be changed. Choosing another one, by mouse or arrow keys, opens that; what isn't saved is asked about first.

| Column | Content |
| --- | --- |
| Referral Type | To, From, or for a custom one the practice's own name of the field Referrals |
| Name | The source, with its title; "(a patient)" when it is one |
| Date, Status | |
| Proc | The procedure it is for: "#14- RCT" |
| Note | The patient note |
| Email | Shows when one asks for the column |

Opened from a procedure, it has only that procedure's referrals, with **Show All** for the rest.

## What one can do

- **Referred from, Refer to,** and a custom one that is neither. A new one begins today. A source who is a doctor makes it a transition of care, except a custom one. A referral out begins with who refers: the user who is a provider, else the provider of the last visit, else the patient's own.
- **Change one.** Only what was changed is sent, with its version. Another source can be chosen in the field Name, or with **Select Referral**, which opens the [list of the sources](referrals.md) over the panel: there one is added or changed too, and what was typed here stays. Only a referral out has a Referring Provider. The notes of the source itself are only read here.
- **Up, Down** change the order. From a procedure, the order among its own.
- **Detach** asks. The source stays in the practice's list.

With the measure for the summary of care switched on (`ShowFeatureEhr`), a referral out without a referring provider, or one that is no transition of care, is asked about before it is saved.

If a colleague has changed the same referral meanwhile, the save is refused. The form then has what is stored now, with what was typed on top, and says so.

Adding, changing and ordering need "Referral, Attach to Patient", Detach needs "Referral, Delete from Patient". Without the first everything can be read.

## From another page

`openPanel("referrals-patient", { PatNum, ProcNum, RefAttachNum })`; the last two may be left out.

## Operations

`getPatientReferrals` for the list with its versions, `createRefAttach`, `updateRefAttach`, `deleteRefAttach`, `moveRefAttach`; those of the [sources](referrals.md) in their list. The sources come from the reference data.

## Not here yet

| What | Why |
| --- | --- |
| The summary of care that the Windows app sends by itself when a patient is referred to a doctor with a direct address | With [EHR](ehr.md#what-waits). Nothing is sent from here, and the page sends nobody anywhere |

**Referral slip** opens filled, on the source's own layout or the usual one, with the provider who refers. Nothing is kept before Save there. The slips that are kept stand with the referral and open by a click.

**Write letter**, at one to somebody and where the practice uses drafts, writes a letter from the chart beside it ([visit-summary.md](visit-summary.md#two-more-of-the-same-kind)). `openPanel("referrals-patient", { PatNum, start, onMade })` begins with a new one whose fields are filled, as a dictated next step does; it is stored with Save.

## Where it does something else

| Windows app | Here |
| --- | --- |
| Two windows, one over the other, and a third to choose the source | One panel; the source is chosen in the field Name, or in the list that opens over it |
| The dates of the slips in a list beside the form | One line below the form |
