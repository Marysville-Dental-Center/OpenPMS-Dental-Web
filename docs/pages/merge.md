# Merge (`merge`)

**Address** `/tools/merge/{Kind}`, with the two records as `?from= into=` · **size** M · **phase** 6 · [parity.md](../parity.md#tools)

Two records of the same thing become one. The windows are `FormPatientMerge`, `FormProviderMerge`, `FormReferralMerge`, `FormMedicationMerge`, `FormDiscountPlanMerge`,
`FormBillingTypeMerge` and `FormImageCatMerge` of the menu, and those that were opened from a list: `FormAllergySetup`, `FormDiseaseDefMerge`, `FormInsPlansMerge` with
`FormInsPlansMergeWarning`, `FormCarrierCombine` and the button Combine of `FormEmployers`.

**Status.** 2027-01-01. Built, but for what stands at the end.

## The same for every kind

1. Both stand side by side: the one that goes at the left, the one that stays at the right, each with its number.
2. Below them: what does not match, what goes where, and how much hangs on the one that goes. All of it is there before **Merge** can be pressed.
3. The question names both and says that the results are permanent. The keyboard begins at Cancel.
4. One request goes out, with its key. A second press does nothing.
5. **When the answer is lost**, or the server fails in the middle, the page says that it isn't known. It sends nothing again. It reads what the server has and says it:
   the one that went is gone, or is still there. **Look again** only looks. **Choose others** begins anew, and then it is a person who decides.
6. A refusal says that nothing was merged, and why.

The two stand in the address by number, never by name, so that a list can lead here with one of them chosen.

## The kinds

| Kind | The one that goes | What is compared | What is counted | Permission | Operations |
|---|---|---|---|---|---|
| `patients` | Archived | First name, last name, birth date; patient fields | The family that moves with a guarantor, by name | `PatientMerge`, `FamilyModule` | `getPatientsToMerge`, `getFamilyModule`, `mergePatients`, `getPatientMergedInto` |
| `providers` | Hidden, marked as deleted | NPI, Full Name | Active patients, claims | `ProviderMerge` | `countProviderUses`, `mergeProviders` |
| `referrals` | Deleted | Referral Name, Title, Is Person, Is Doctor | Patients | `ReferralMerge` | `listRecordUses`, `mergeReferrals` |
| `medications` | Deleted | Medication Name, GenericNum, RxCui | Patients | `MedicationMerge` | `listRecordUses`, `mergeMedications` |
| `discount-plans` | Deleted | Description, Fee Schedule, Adjustment Type | Patients | `InsPlanEdit` | `listDiscountPlans`, `mergeDiscountPlans` |
| `billing-types` | Hidden | Item Value | | `DefEdit` | `mergeDefinitions` |
| `image-categories` | Hidden | | | `DefEdit` | `mergeDefinitions` |
| `allergies` | Deleted | Allergy, Medication, UNII code | | `AllergyMerge` | `listAllergyDefs`, `mergeAllergyDefs` |
| `problems` | Deleted | Problem, ICD-10, SNOMED CT | After the merge | `ProblemDefEdit` | `mergeDiseaseDefs` |
| `insurance-plans` | Deleted | Every field of Edit Insurance Plan, and the benefits, each with both values | Subscribers | `InsPlanMerge` | `listInsPlansShown`, `getInsPlan`, `listBenefits`, `mergeInsPlans` |
| `carriers` | Deleted | The twelve that the window compares. What only the one that stays has is no difference | Subscribers | `InsCarrierCombine` | `listRecordUses`, `combineCarriers` |
| `employers` (needs `InsCarrierCombine` where the server lists `AsksPermission`) | Deleted | Employer | Patients, subscribers | | `listRecordUses`, `combineEmployers` |

## Rules of single kinds

| Rule | Read in |
|---|---|
| **Patients:** one with insurance and one with a discount plan can't be merged. With two discount plans the one that stays keeps its own | `FormPatientMerge:91` |
| Another name or birth date is said. Where eClinicalWorks is on in tight or full mode, also that they are merged there first | `FormPatientMerge:103` |
| A patient field that both have with different values is chosen on the page. It begins with the value of the one that stays | `ApiPatientMerge.GetPatFieldConflicts` |
| Files that could not be copied are counted afterwards. An older server doesn't count them; then the page says to check the images | `FormPatientMerge:209` |
| Was the one that went the selected patient, the one that stays is selected | `FormPatientMerge:217` |
| The birth date is whole, and the API enters in the audit trail that it was shown. The page keeps it no longer than it shows it | `PatientForMerge` |
| **Providers:** one who is deleted can go, and can't be the one that stays | `FormProviderMerge` |
| **Medications:** a generic with brands can't go | `FormMedicationMerge` |
| **Image categories:** the one that keeps the attachments of tasks is told before | `FormImageCatMerge:45` |
| **Insurance plans:** the server asks before data of the Blue Book is deleted | `FormInsPlans:282` |
| **Problems:** patients who had both, and fields of sheets and eForms with the old name, are told afterwards | `DiseaseDefs.GetMergeSummaryText` |

## Differs from the windows, on purpose

| What | Why |
|---|---|
| One question in place of two or three | What they said stands on the page before |
| Two at a time, also for insurance plans, carriers and employers, where the window takes several | Both sides can be compared. The next one goes into the same |
| The page says what does not match also for discount plans, billing types and allergies | The windows don't |

**Keys:** in a field one types a part of the name or the number, arrows and Enter choose.

## What is missing

| What | Why |
|---|---|
| How many patients have a problem or an allergy, before the merge | `listRecordUses` has no such kind (X1 in [parity.md](../parity.md#operations-that-are-missing)) |
| Prescription templates, operatories, the items of a patient field's list | They are merged in their own lists: Prescriptions, Operatories, Patient Field Defs |
| The answer of a merge that takes longer than a minute | The web server waits that long for any save. Then the page looks at what the server has, as after any lost answer |
