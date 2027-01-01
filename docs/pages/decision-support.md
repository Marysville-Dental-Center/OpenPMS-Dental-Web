# Clinical decision support (`decision-support`)

**Panel** `openPanel("decision-support", { PatNum })` · **size** M · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#chart)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/decision-support`), but for what stands [at the end](#what-is-missing). The rules themselves are in [setup-ehr.md](setup-ehr.md).

Two things go by this name. Before a problem, a medication, an allergy, a lab result or a vital sign is saved, the rules that hold show in a question; that is `app/decisions.tsx`, and the pages that save call it. This panel shows
for one patient what holds now, what there is to read, and what was given. Files in `OpenPmsDental/Forms/` of the Windows app.

It opens from the menus "…" of the [Chart](chart.md), of [Medical](medical.md) and of the [EHR](ehr.md).

## What it shows

| | Rule | Read in |
|---|---|---|
| **The practice's rules** | Those that hold for the active problems, the medications not stopped and the active allergies. Only for somebody with Show CDS, and only of the kinds that they have. The server finds them | `FormCDSIntervention` |
| **To read, for this patient** | The practice's links that fit: by a problem, a medication (also one known by its RxNorm code alone), a tobacco assessment, or a lab result, whose value is compared as a whole number | `FormEhrEduResourcesPat`, `EduResources.GenerateForPatient` |
| **Given before** | When which link was given | `FormEhrEduResourcesPat`, the list below |

## What staff do

| To do | Rule |
|---|---|
| Open a link | In a page of its own, which isn't told where somebody came from. What is no address of the web is shown and is no link |
| Given to the patient | Notes it for the measures of the EHR, with the link and the time of the practice. In the Windows app this happens when the page is printed |
| Delete an entry | After a question, with `EhrMeasureEventEdit` |

## Operations

`getMedicalHistory`, `listEhrMeasureEvents`, `createEhrMeasureEvent`, `deleteEhrMeasureEvent`, `listLabResults`, `listEhrLabResults`, `listEduResources`, `listCDSPermissions`, `matchEhrTriggers`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| The rules can be looked at any time | In the Windows app they come only when something is entered |
| A stopped medication fits no link | It says what the patient takes now |

## What is missing

| What | Why |
|---|---|
| The info button | It asks a service outside of the practice about a code of the patient. Whether a page may do that is to be decided first |

**Tablet:** the panel at the foot. **Phone:** the same.

## Related

[setup-ehr.md](setup-ehr.md) · [medical.md](medical.md) · [ehr.md](ehr.md)
