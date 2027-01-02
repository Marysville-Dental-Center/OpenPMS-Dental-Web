# EHR (`ehr`)

**Address** `/patients/{PatNum}/ehr`, and `?part=encounters` for a part · **size** L · **phase** 7 · [parity.md](../parity.md#chart)

Records about a patient that have no page of their own: vaccines, amendments, encounters, care plans and reminders, and what was recorded about them. Words and parts as in [ui.md](../ui.md).

Read from the Windows app at 6db79b093, and compared with version 1.0.4: `FormEHR`, `FormEhrVaccines`, `FormEhrVaccinePatEdit`, `FormVaccineObsEdit`, `FormEhrAmendments`, `FormEhrAmendmentEdit`, `FormEncounters`, `FormEncounterEdit`,
`FormEhrCarePlans`, `FormEhrCarePlanEdit`, `FormEhrReminders`, `FormEhrElectronicCopy`, `FormInterventions`, `FormEhrNotPerformed`, `FormEhrMedicalOrders`, `FormEhrMeasureEvents`, `FormEhrMeasureEventEdit`.

**Status.** Built in `web/src/modules/ehr`. Not yet, and marked "In the Windows app": see [What waits](#what-waits).

| File | What |
|---|---|
| `EhrPage.tsx` | The list at the left and the chosen part |
| `ehr.ts` | The parts, the choices of the fields, observations and their groups, reminders in words |
| `PartCard.tsx`, `RecordPanel.tsx`, `fields.tsx` | What every part uses: its list, a record beside it, and a moment, a provider or a code as a field |
| `Vaccines.tsx`, `Amendments.tsx`, `Encounters.tsx`, `CarePlans.tsx`, `Events.tsx` | The parts with records to edit |
| `Lists.tsx` | The parts that are lists only |
| `Measures.tsx`, `Summaries.tsx` | Where each measure is entered, with the practice's explanations; what was given, sent and received |
| `ObservationsOfVisit.tsx` | What was seen in an appointment: `openPanel("appointment-observations", { AptNum, PatNum, ClinicNum })` |

The page opens the patient's chart first, as the Chart module does.

## The page

The parts stand in a list at the left, on a phone in a field above. It opens with Vaccines; the chosen part is in the address. **Edit Events** is under "…".

| Part | Rule | Read in |
|---|---|---|
| Measures | Where each is entered: problems, medications, allergies, vital signs, smoking and family history in [Medical](medical.md), lab orders in [Medical Labs](labs.md), demographics at the patient. At Medication Reconcile the doctor whom the patient comes from is added to the referrals (`createRefAttach`, needs `RefAttachAdd`); only a doctor can be chosen. What only the practice explains (interaction checks, formulary checks, the security risk analysis, the two registries) is recorded here as a new event, which begins with the words of the last one. The page doesn't say whether a measure is met | `FormEHR:66–135`, `FormEHR:417` |
| Vaccines | The date and the vaccine, or "Not administered" with the note. Below it whether the patient allows exporting to other EHRs | `FormEhrVaccines:25–60` |
| A vaccine | Needs its vaccine; one that isn't administered needs a note and has none. A new one begins with now and the city of the patient's clinic, else the practice's | `FormEhrVaccinePatEdit:336–390` |
| Observations | A question and a value, by its kind: a code, a date, a number with units, a text. Several can be one group. They are saved with their vaccine | `FormVaccineObsEdit:64–170` |
| Amendments | Who asked, for what, and whether it was accepted. The source's name and a description are needed. Dates that are left empty are set by the API | `FormEhrAmendmentEdit:112–160` |
| Its scan | A PDF or a picture is added with Save, seen, replaced or deleted | `FormEhrAmendmentEdit:68–110` |
| Clinical Summ., Summary of Care | When one was given to the patient, sent to another doctor (with a referral or not) and received, and deleting such a record. The documents themselves wait | `FormEhrClinicalSummary:29`, `FormEhrSummaryOfCare:30–90` |
| Encounters | A date, a provider and a code of CDT, CPT, HCPCS or SNOMED CT | `FormEncounterEdit:126–200` |
| Care Plans | A date, a goal of SNOMED CT and instructions. Where SNOMED CT isn't imported the page says so above the list | `FormEhrCarePlanEdit:54–80` |
| Reminders | Those whose rule fits the patient, as the API answers them, and the record of those that were sent. Recording sends nothing. The confidential way of contact is chosen above them, and saved at once | `FormEhrReminders:29–133`, `FormEhrPatientConfidentialPrefEdit` |
| Electronic Copy | When one was asked for and when it was provided. Provided records the request as well when there is none in the last 5 days | `FormEhrElectronicCopy:28–92` |
| Interventions, Not Performed | To see and to delete | `FormInterventions:27–120`, `FormEhrNotPerformed:26–150` |
| Labs/Rads 2011 | Only to read | `FormEhrMedicalOrders:25–60` |
| Observations of an appointment | A panel beside the appointment, where the practice uses the EHR. Ten questions; an address, a code of LOINC, SNOMED CT, ICD-9 or ICD-10, a date, a number with units, or a text. The address is the clinic's, else the practice's, goes only with Treat Facility Location, and isn't stored | `FormEhrAptObses`, `FormEhrAptObsEdit:175–235` |
| Education Resources | The links that fit the patient and what was given before, in the panel [decision-support](decision-support.md) | `FormEhrEduResourcesPat` |
| Edit Events | By kind and date, of this patient or of all, with the audit trail of these edits. To change one needs `EhrMeasureEventEdit`. Only an assessment of tobacco is deleted here | `FormEhrMeasureEvents:34–80`, `FormEhrMeasureEventEdit` |

Whatever is deleted is asked about first. When somebody else has changed a record meanwhile, what was typed stays and is saved again; observations that the other person added stay as well.

## What waits

| Part | Why |
|---|---|
| The documents of Clinical Summ. and Summary of Care: making, sending, reading, comparing; the copy itself in Electronic Copy | H1, H2: the API makes and reads such documents for a folder, not for a page |
| The summary of care that goes to the patient's portal by itself with a referral | H1. The switch for it is in [Setup](setup-ehr.md) |
| Adding in Interventions and Not Performed | H4: which codes fit |
| Export and Submit of vaccines, Export HL7 of an appointment's observations | H5 |
| Whether a measure is met | H3, only if wanted |

The numbers are those of [parity.md](../parity.md#operations-that-are-missing).

## Left out

Encryption and Hash. Measure Calc, Quality Meas. and Patient List are about all patients: Patient List is among the
[Reports](reports.md), which say that Measure Calc is done in the Windows app. Quality Meas. only says there that the measures of 2027 aren't in the program.

The description of a code of CPT, HCPCS, CVX or RxNorm in Not Performed: the API finds those one at a time. The code is there.

## Operations

`listVaccinePats`, `getVaccinePatWhole`, `saveVaccinePat`, `deleteVaccinePat`, `getEhrPatient`, `updateEhrPatient`, `listEhrAmendments`, `getEhrAmendment`, `createEhrAmendment`, `updateEhrAmendment`,
`deleteEhrAmendment`, `getEhrAmendmentFile`, `saveEhrAmendmentFile`, `deleteEhrAmendmentFile`, `listEncounters`, `getEncounter`, `createEncounter`, `updateEncounter`, `deleteEncounter`, `listEhrCarePlans`,
`getEhrCarePlan`, `createEhrCarePlan`, `updateEhrCarePlan`, `deleteEhrCarePlan`, `listReminderRulesForPatient`, `listEhrMeasureEvents`, `getEhrMeasureEvent`, `createEhrMeasureEvent`, `updateEhrMeasureEvent`,
`deleteEhrMeasureEvent`, `listInterventions`, `getIntervention`, `deleteIntervention`, `listEhrNotPerformeds`, `getEhrNotPerformed`, `deleteEhrNotPerformed`, `listEhrSummaryCcds`, `getEhrSummaryCcd`, `deleteEhrSummaryCcd`, `listMedicalOrders`, `listLabPanels`, `listCpts`,
`listHcpcses`, `listSnomeds`, `listLoincs`, `listIcd10s`, `listICD9s`, `listUcums`, `listEhrAptObses`, `getEhrAptObs`, `createEhrAptObs`, `updateEhrAptObs`, `deleteEhrAptObs`, `getMedication`, `listAllergyDefs`, `getPatient`, `updatePatient`.

## Related

[medical.md](medical.md) · [labs.md](labs.md) · [chart.md](chart.md) · [patient-edit.md](patient-edit.md)
