# Clinics (`clinics`)

**Address** `/lists/clinics` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

The windows are `FormClinics` and `FormClinicEdit`, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/clinics`).

| | Rule | Read in |
|---|---|---|
| The list | Those that one may use, with their specialties and the number of patients. Non-patients, archived, deceased and deleted ones aren't counted | `Clinics.GetListClinicPatientCount` |
| Order | One drags them; a hidden one that doesn't show keeps its place. **Order Alphabetical** is the practice's setting, and then they can't be dragged | `FormClinics` |
| Edit Clinic | A description and an abbreviation, which no other clinic that shows may have; phone and fax with ten digits or none; an External ID that is a number. Only what was changed is sent | `FormClinicEdit` |
| Who bills | The practice's provider, the treating one, or one alone, who must be chosen | `FormClinicEdit` |
| Providers | Those who work in all clinics or in this one. One who is there already stays | `Providers.GetProvsForClinic` |
| Own settings | The billing type, benefits always to the patient, and claims without assignment of benefits: each the practice's, or the clinic's own | `FormClinicEdit` |
| Is Medical | Not where eClinicalWorks is on in tight or full mode; what the clinic has stays | `FormClinicEdit:94` |
| Hidden | Not while the clinic has patients, or is the only one of a user who is limited to clinics. The server says so, with the number or the names | `saveClinic` |
| Headquarters | First in the list for whoever may change clinics: the patients who have no clinic. They can be moved into one, and back. It isn't opened and keeps its place | `FormClinics.DoIncludeHQInList` |
| Move Patients | Every patient of the marked clinics, whatever their status. The question says how many | `FormClinics` |

**Permission:** Clinic Edit, to change, order and move.

**Operations:** `getReferenceData`, `listDefLinks`, `countPatientsBy`, `getClinicWhole`, `saveClinic`, `reorderClinics`, `movePatientsToClinic`, `savePreferences`.

Other than in the Windows app: the order counts at once, and not when one closes the window; the time zones are those of the United States and Canada, and another that is stored stays.
