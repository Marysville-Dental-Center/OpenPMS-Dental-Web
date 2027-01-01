# Problems, medications, allergies (`list-clinical`)

**Address** `/lists/clinical?view=problems`, `medications` or `allergies` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

What a patient's medical history is made of. The windows are `FormDiseaseDefs`, `FormDiseaseDefEdit`, `FormMedications`, `FormMedicationEdit`, `FormAllergySetup` and `FormAllergyDefEdit`, read at
[OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/clinical`).

| | Rule | Read in |
|---|---|---|
| Problems | In the practice's own order: one drags them, while all of them show. **Alphabetize** asks first. The order is saved with the whole list, as it is at that moment | `FormDiseaseDefs` |
| RxNorm | Without a number in the search, names with a strength stay away, as the window begins with **Ignore Numbers**. Whoever wants a strength types its number too | `FormRxNorms` |
| Map to ICD-9 | Of the window SNOMED CT: each problem with an ICD-9 code and none of SNOMED CT gets the one that belongs to it alone. Asked before | `FormSnomeds` |
| Problem | A description. A code that is chosen now must be no other problem's; names may repeat | `FormDiseaseDefEdit` |
| Codes | ICD-9, ICD-10 and SNOMED CT are searched at the server by words or by the code, in the tables that the practice has imported | `FormSnomeds`, `FormIcd10s` |
| Medications | A search finds each word in the name or in that of the generic, and the beginning of an RxNorm code. What is in use, and what has no RxNorm code, is marked | `Medications.IsSearchMatchWords` |
| Generic and brand | **Add** makes a generic, **Add Brand** in its menu a brand. Notes are written at the generic, and a brand shows them | `FormMedicationEdit` |
| Medication | A name, which doesn't change afterwards. Without an RxNorm code it asks first. A code that another medication has is refused | `FormMedicationEdit` |
| Hidden | A switch in the line. Hiding a generic says which of its brands are still offered | `FormMedicationEdit` |
| Import, Export | A file of this app or of the Windows app, or an older one with tabs. What is there already is left out. An export has its line in the audit trail first | `MedicationL` |
| Allergy | A description, and either a medication or a UNII code of ten letters and digits | `FormAllergyDefEdit` |
| Merge | From the menu of a problem or an allergy to the other merges in Tools, where the one that stays is chosen. Medications are merged there too | `FormDiseaseDefs`, `FormAllergySetup` |
| Delete | Asks first. What is in use stays, and the server says so; it can be hidden instead | all three |

**Permissions:** Problem, Medication and Allergy Definition Edit, each for its own list; Allergy Merge to merge two allergies. Without them the lists can be looked at.

**Operations:** read, add, change and delete of `DiseaseDef`, `Medication` and `AllergyDef`; `getAllDiseaseDefs`, `replaceDiseaseDefs`, `fillDiseaseDefSnomedCodes`, `listMedicationsInUse`, `listRecordUses`, `importMedications`,
`logAuditLines`, `listICD9s`, `listIcd10s`, `listSnomeds`, `listRxNorms`.

## What is missing

| What | Why |
|---|---|
| More than 1000 allergies | The page says so, and shows the first ones |
