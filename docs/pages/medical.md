# Medical

Id `medical`, address `/patients/{PatNum}/medical`, phase 1 to look at, phase 3 complete, size M. It belongs to the patient's Chart. Parts and words as in [ui.md](../ui.md).

Read from the Windows app at 6db79b093, and compared with version 1.0.4. Files: `OpenPmsDental/Forms/FormMedical.cs` with its parts `Dictated` and `VisitConsent`; `FormMedPat`, `FormAllergyEdit`,
`FormFamilyHealthEdit`, `FormVitalsignEdit2014`, `FormEhrMeasureEventEdit`, `FormInterventionEdit`, `FormEhrNotPerformedEdit`, `FormCDSIntervention`; the pickers `FormMedications`,
`FormAllergySetup`, `FormDiseaseDefs`; `WpfControlsOD/Frms/FrmDiseaseEdit`, `WpfControlsOD/Logic/OtherEntryConvertL`; the rules in `Vitalsigns`, `OtherEntryConverts`, `HealthSaves`.

**Status.** Built in `web/src/modules/medical`: the seven tabs on one page, each entry with its panel, and every save. Not there yet: the info button for reference links.

| File | What |
|---|---|
| `opening.ts` | The patient's chart is opened first |
| `reading.ts`, `history.ts` | What is read, and the words of the lists |
| `fields.ts`, `form.ts` | The fields of each record and their checks; what becomes of a save |
| `saves.ts`, `decisions.tsx` | All saves; the practice's decision support rules |
| `Medical.tsx`, `ListCard.tsx` | The page and its lists |
| `Entry.tsx`, `Panels.tsx`, `Tobacco.tsx`, `Lookups.tsx` | The panels; finding a code, and adding to the practice's lists |
| `DictatedHistory.tsx`, `dictated.ts` | What was dictated, read beside the chart; the rules by which a heard line is one to enter |

## What it shows

| Card | Columns | Beside it |
|---|---|---|
| Allergies | Allergy, Reaction with its date, Status. An entry that stands for none is not red. An empty list says that nobody has asked yet, never that there are none | Show Inactive, Add |
| Medications | Brand (generic), Notes for Patient, Notes (of the generic, for all patients), Status; Source where an order came from eRx | Show Discontinued, Add, Current Meds Documented today |
| Problems | Problem, Patient Note, Status. Resolved ones show, inactive ones are hidden | Show Inactive, Add |
| Family Health History | Relationship, Name, Problem | Add |
| Title | When an allergy, problem or medication was entered or changed last (`LastReviewed` of `getChartHealthHistory`) | |
| Medical Info | Med Urgent, Medical Summary, Medical History, Service Notes, Premedicate | Edit |
| Vital Signs | Date, BP, Pulse, Height, Weight, BMI, and the note below the row. The latest first | Add |
| Tobacco Use | Current Smoking Status and when it was assessed last; on request all assessments and interventions, the latest first | Assessment; Cessation Intervention under "…" |

- **Family Health History and Tobacco Use** are there only with the practice's setting for the quality measures (`ShowFeatureEhr`), as in the old window.
- **What waits on a form** ([ui.md](../ui.md#the-frame)) stands above its list, and on the paper of it. An empty list of allergies then says only that nothing is entered in the chart.
- **A medication is active** as long as its stop date is empty, today or later.
- **Where there is one column**, on a tablet and beside a panel, Medical Info comes first, so that what is urgent is in view at once. No alert is ever cut off.
- **Long lists** show eight rows, vital signs five, and **Show all**.
- **BMI** is pounds times 703 by inches squared, with one decimal. Overweight, Underweight and the BMI Percentile are the API's.

## What one does

| Old function | New place |
|---|---|
| Double click on a row | A click on its name, or **Edit** in the row's menu |
| Add Medication, Add Allergy, Add Problem, Add Family History, Add Vital Sign | **Add** at each list. Several problems at once, as before |
| Delete, Remove | In the row's menu and in the panel. Asked each time |
| Today beside Date Stop | **Stop Today** in the panel; in the menu of a medication it saves at once |
| Convert, for what a patient typed as "Other" | In the panel, and in the row's menu. What fits the typed words is chosen already, if only one does. With an active entry of the same name it asks: Merge, or keep both |
| Edit this medication for all patients | **Edit** at Medication Notes: the notes. The rest of a medication is in Setup |
| Add in the three pickers | **Add one to the list**: by its name. Everything else about it is in Setup |
| The notes, the check box Premedicate, Current Meds Documented | The notes in a panel; the other two save at once. What warns of something never goes by one press: Premedicate, the urgent note emptied, an allergy or problem set inactive or deleted, a medication stopped. Each is asked about by its name, beginning at Cancel; afterwards the page says it, with **Undo** but for what was deleted |
| Smoking status, Assessed, the filters, all SNOMED CT codes | One panel, **Assessment** |
| Intervention, Patient Declined | **Cessation Intervention** |
| The patient's answer on recording visits, and Record a New Answer | Below the title, where the practice records visits |
| Growth Chart | Under **…**: height and weight by age, and the same as a list. Only for who may see the birth date, as a point's place tells it |
| Medication Reconcile, which the old program has in EHR | Under **…**: a card on the page with the image that was brought, which stays in view while one changes the medications beside it, and the days on which it was done |
| Print Medications, Print Medical | Under **…**, the lists as the page shows them, with the discontinued and inactive ones where they are shown. Over as many sheets as they need; the old one has one sheet for the history. The birth date is whole on paper |
| Save | There is none for the whole page: each panel has its own |

## What was dictated

**Dictate**, at the top of the page, is there with a server that takes recordings. It makes lines of what was said about allergies, medications and problems. A machine heard them, so:

- **Nothing goes into the chart without a tick at its line**, and no line is ticked beforehand. Each is saved by the same operation as with Add, with the practice's decision support asked first. Another choice from the list, or another text, takes the tick away.
- **The heard words** stand beside each line, and the whole text below. What wasn't found in it is marked.
- **It only adds.** "No known allergies" while the chart has active ones is shown as a contradiction that names each, and changes nothing. A medication or a problem that is said with a no, as over, or of the family can't be ticked.
- **An allergy is never made harder to enter by its reaction.** "Stopped breathing" and "no longer conscious" say nothing against it. Closed are only the clear cases: that the patient has none, or not this one, and nothing else is said; or that somebody of the family has it. Where it can be read in two ways the line says **Please read**, and can be ticked.
- **What the chart has already** is marked so, also when it isn't active any more, and isn't added a second time.
- **An entry of the practice's list is offered only when its whole name was said.** Otherwise a person looks for it. Names that sound or read alike, in the chart and in the list, are shown beside it, each whole.
- **Dose and directions** go along as they were heard, whole: with a medication and a problem as the note, with an allergy as the reaction. A reaction of more than 255 characters is shortened by a person.
- **When one isn't saved** the rest stays ticked, and the page says why. After a lost answer nothing of that line can be changed until it is known.
- **Done** deletes the recording and its text. It asks first when lines are left.

In the Windows app staff read the words and type the entry by themselves; the rest is the same.

## What it checks and asks

| When | Check or question | Who |
|---|---|---|
| Allergies, medications, problems, a stored assessment | `PatAllergyListEdit`, `PatMedicationListEdit`, `PatProblemListEdit`, `EhrMeasureEventEdit`. Without it a panel can be looked at | Page, API |
| Something new in the practice's lists | `AllergyDefEdit`, `MedicationDefEdit`, `ProblemDefEdit`; the same for the notes of a medication | Page, API |
| Allergy | "Please select an allergy." | Page |
| Family health | "Name required.", "Problem required." | Page |
| Vital signs | A date, not before the patient's birthdate; numbers | Page, API |
| Pregnancy | The API links the problem that is there or adds the practice's usual one. Without one it asks which (`no_pregnancy_def`) | API |
| Dates of a problem that vital signs are linked to | They have to cover the exams (`pregnancy_exams`) | API |
| Tobacco use | "You must select a tobacco status.", "You must select an intervention code." Without the practice's value sets it says how they are imported | Page |
| A medication against smoking | Opens as one of the patient's medications. More than six months before the intervention, or after it: a word about it | Page |
| Before something is added or changed | The practice's decision support rules that hold for it, to those who are to see them. One can go back. When the rules can't be asked, that is said too | API, page |

## What it saves

The page opens the patient's chart first, as the Chart module does (`getChartModule`), once for each time that somebody enters it with a patient, and not again for who comes from the
Chart. When that is refused it shows why and reads nothing else. Then everything is read with `getMedicalHistory`, and its answer comes back with every save.

| What | Operation |
|---|---|
| Notes, Premedicate, smoking status, medications documented | `saveMedicalHistory` |
| Allergies | `createAllergy`, `updateAllergy`, `deleteAllergy`, `convertPatientAllergy` |
| Medications | `createMedicationPat`, `updateMedicationPat`, `deleteMedicationPat` |
| Problems | `createDisease`, `updateDisease`, `deleteDisease`, `convertPatientProblem` |
| Family health | `createFamilyHealth`, `updateFamilyHealth`, `deleteFamilyHealth` |
| Vital signs | `saveVitalsign` (the whole exam), `deleteVitalsign` |
| Assessments, interventions | `createEhrMeasureEvent`, `updateEhrMeasureEvent`, `deleteEhrMeasureEvent`; `createIntervention`, `updateIntervention`, `deleteIntervention`; `findOrCreateMedication` |
| The practice's lists | `createMedication`, `updateMedication`, `createAllergyDef`, `createDiseaseDef` |

Beside them it reads `listAllergyDefs`, `listSnomeds`, `listRxNorms`, `listLoincs`, `listCDSPermissions`, `matchEhrTriggers`, `getMedication`.

| What comes back | What happens |
|---|---|
| Somebody else changed the record (412) | What they changed is taken over, what one typed stays, and a person saves again. Where both changed the same, it says so first |
| Somebody else deleted it | It says so; nothing is made anew |
| The answer was lost | It says so and reads the history. Nothing is sent again by itself. What makes something new: the page is closed until an answer is there, and only the very same can go again |
| The notes of Medical Info | The operation takes no version. The page compares what it began with and what is stored now, and asks a person when both changed the same note |
| One of several problems is refused | Those before it are added and aren't sent again |

## Where the web app differs

| | Windows app | Here |
|---|---|---|
| Saving | The notes and the documented medications with Save for the whole window, the lists at once | Everything at once |
| Vital signs | The oldest first | The latest first, as only the first rows show |
| Decision support | For an allergy, and for whatever is changed, after it is saved | Always before, so that one can go back |
| Smoking status and tobacco status chosen together | Two assessments | One, with the tobacco status |
| Current Meds Documented, back to No | Asks for the reason | The same with the server after 1.0.0: the reason and a note are recorded first (`createEhrNotPerformed`), then the No. With an older one it says that the reason is recorded in the Windows app ([parity.md](../parity.md#operations-that-are-missing), M1) |
| Interventions for the BMI in the vital signs, not performed for another reason | In the window | In the Windows app. What is recorded stays |

## Related

[chart.md](chart.md) · [perio.md](perio.md) · [parity.md](../parity.md#chart) · [ui.md](../ui.md)
