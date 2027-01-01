# Patient information

Id `patient-edit`, address `/patients/{PatNum}/edit`, phase 2, size L. Parts and words as in [ui.md](../ui.md); what is around it stands in [Family](family.md).

Read from the Windows app: `Forms/FormPatientEdit*.cs`, `Frms/FrmPatientAddAll`, `FrmGuardianEdit`, `FrmAddressCompare`, `Misc/OptOutTextL.cs`. The rules are
functions in `web/src/modules/family/edit`, each file with its tests beside it. The screens come after them.

## Contents

- [What it shows](#what-it-shows)
- [While one types](#while-one-types)
- [What Save checks and asks](#what-save-checks-and-asks)
- [What is sent](#what-is-sent)
- [A new patient](#a-new-patient)
- [Add family](#add-family)
- [Rights](#rights)
- [Operations](#operations)
- [Where it does something else](#where-it-does-something-else)

## What it shows

Eight sections (`sections.ts`): Name, Address and phone, Billing and providers, Relationships, Emergency, Public health, Hospitals, Other. Save and Cancel stand
below. A field that the practice requires has an asterisk.

| Setting | What it changes |
| --- | --- |
| `EasyHidePublicHealth`, `EasyHideHospitals`, `EasyHideMedicaid`, `EasyNoClinics` | The section or the fields aren't there, and nothing of them is required |
| `ShowFeatureEhr` | Mother's maiden names, Date-Time Deceased |
| `ShowPreferredPronounsForPats` | Preferred Pronoun |
| `ShowFeatureSuperfamilies` | Included in super family billing, for a guarantor in a super family |
| `LanguageAndRegion` | Canada: SIN, Postal Code, Province, Eligibility Exception Code instead of Student Status. Great Britain: Postcode, no state |
| Program link TrophyEnhanced | Trophy Folder |
| eRx with DoseSpot | DoseSpot Access Medication History Consent |
| An HL7 definition with `ShowDemographics` `Show` | Everything can be read, Save is off |

SSN and birth date come masked or not at all. **View** shows them (`showPatientField`, which writes the audit trail); what was only looked at isn't sent.

## While one types

`typing.ts`: an SSN of nine digits gets its dashes in America, a capital at the start of names and addresses, states in capitals, telephone
numbers as (503)555-0101 in America and Canada. Leaving the ZIP code fills city and state when both are empty; with several towns it asks which, and a code that isn't in the list can be added. Of the races, declined and other stand alone.

**Relationships** (`relationships.ts`) are those of the whole family and are saved with the patient. Defaults replaces them all, after a question when there are any:
each child gets the eldest woman and the eldest man of the family, both ways.

## What Save checks and asks

The order is `steps.ts`, the way from the click to the saved patient `flow.ts`. Cancel at any question saves nothing.

1. What is typed: texts that are too long, birth date, Date of First Visit, the dates of the hospital, Date-Time Deceased, Ask To Arrive
   Early, primary provider, and the SSN: one that is masked is refused, another form is a question in America.
2. Required fields (`required.ts`): "Required fields are missing or incorrect.  Click OK to save anyway or Cancel to return and finish editing patient information."
   Cancel marks what is missing. Of one kind of condition one is enough, and every kind has to hold; of a birth date the age counts.
3. The address (`address.ts`), when it is new or changed, in the United States, and the practice has it on. What the postal service found stands beside what was typed:
   Yes takes it, No keeps one's own, closing goes back. When there is no answer one can save all the same.
4. The data: last name, county, site, what was to be specified, and for a new patient the clinic.
5. The API's answers (`refusals.ts`): a patient who might already exist, and appointments in the future of a patient who died, are questions; the save goes once more with
   the answer. A chart number that is taken says whose it is.

After the save, in this order: the appointments that one agreed to delete, and the consent for the prescribing service, which is stored only once the service knows of
it. If one of them fails, the patient is saved and a note says what wasn't done. Of the consent it says what is missing: "The patient is saved. The prescribing service
needs more for the consent: …". When texts were turned off, a note says only if the confirming text didn't go.

## What is sent

`save.ts` compares what was read with what stands there, and sends the differences only. The boxes "Same for entire family" are always sent as they are ticked; the API
copies their group to the other members and names them in `MembersChanged`.

## A new patient

`startPatient` makes the patient with the status Deleted; the window shows Patient. Save finishes it with `IsNew`, Cancel takes it back with `cancelNewPatient`. Choosing
another clinic offers the usual billing type of that clinic.

## Add family

`add-family.ts`. Up to five lines, the first one the guarantor. The last name and the wireless phone of the first line go to the others with a first name as long as they
have no other; provider, billing type, clinic and the insurance box go to all. The e-mail address never does: each patient has another one, or none. A condition of a
required field holds for the whole family when it holds for one line.

The family is one save, its insurance one more for each of the two. The API's answer has the members by age: they are matched by their numbers, which have the order of
the lines. An insurance that fails is told by the name of its carrier: "The family was added, but not this insurance. Add it in the Family module: …"

## Rights

| Permission | For |
| --- | --- |
| `PatientEdit` | The page |
| `ArchivedPatientEdit` | Save and Referred From of an archived patient |
| `PatientBillingEdit` | Billing Type, Included in super family billing |
| `PatPriProvEdit` | A primary provider in place of another one, also through the box for billing and providers |
| `PatientApptRestrict` | Appointment scheduling is restricted |
| `PatientSSNView`, `PatientDOBView` | View |
| `RefAttachAdd` | Referred From |
| `RxCreate` | The consent for DoseSpot |

## Operations

Reading: `getPatientEdit`, the practice's lists. Saving: `savePatientEdit`, `startPatient`, `cancelNewPatient`, `addFamily`, `coverPatients`. On the way: `showPatientField`,
`checkPostalAddress`, `createZipCode`, `getNextChartNumber`, `deleteAppointments`, `shareErxMedicationHistory`. Nothing is missing.

## Where it does something else

- Nothing that isn't shown is required by the page: Clinic without clinics, and the Medicaid fields where the practice hides them. The API still decides: if it requires
  such a field, the page says so as with any other refusal.
- In Add family a clinic is required of the lines that have a name, and not of empty ones.
- The same question of the API is asked once. If it comes again after a yes, the window stays open.
