# Patient information

Id `patient-edit`, address `/patients/{PatNum}/edit`, phase 2, size L. Parts and words as in [ui.md](../ui.md); what is around it stands in [Family](family.md).

Read from the Windows app: `Forms/FormPatientEdit*.cs`, `Frms/FrmPatientAddAll`, `FrmGuardianEdit`, `FrmAddressCompare`, `Misc/OptOutTextL.cs`. The rules are
functions in `web/src/modules/family/edit`, each file with its tests beside it; the screens stand there too. **Add family** is a place of its own:
Id `add-family`, address `/patients/add-family`, size M.

## Contents

- [Where it opens](#where-it-opens)
- [What it shows](#what-it-shows)
- [While one types](#while-one-types)
- [What Save checks and asks](#what-save-checks-and-asks)
- [What is sent](#what-is-sent)
- [A new patient](#a-new-patient)
- [Add family](#add-family)
- [Rights](#rights)
- [Operations](#operations)
- [Where it does something else](#where-it-does-something-else)
- [What it hasn't yet](#what-it-hasnt-yet)

## Where it opens

A wide panel beside the page one is at, and the same form as a page for a bookmark or a second window. Other modules open the panel with
`openPanel("patient-edit", …)`:

| Given | For |
| --- | --- |
| `{ PatNum }` | Somebody who is there |
| `{ JoinPatNum }` | A new member of that patient's family |
| `{ isNew: true, LName, FName, Birthdate, ClinicNum }` | A new patient, with what was typed in the search. It stays in memory and stands in no address and no title |

It reads the patient anew each time. What colleagues change while it is open doesn't touch what somebody types; a save that is refused for it (412) reads the patient
again, puts what was typed on top, and names the fields that both have changed. Ctrl+S saves, Esc closes, and what isn't saved is asked about once.

## What it shows

The names of the sections stand at the top and lead to each. Fields stand in four columns, in two or one where there is less room. What can't be changed can be read and says
why.

Eight sections (`sections.ts`): Name, Address and phone, Billing and providers, Relationships, Emergency, Public health, Hospitals, Other. Save and Cancel stand
below. A field that the practice requires has an asterisk, and so has the name of its section. The patient number stands at the top of Name.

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
| An HL7 definition with `Hide`, or eClinicalWorks in tight mode | The Fee Schedule is only shown, unless eClinicalWorks has "Patient Fee Schedules Set Manually" ([family.md](family.md)) |

SSN and birth date come masked or not at all. **View** shows them (`showPatientField`, which writes the audit trail); what was only looked at isn't sent.

## While one types

`typing.ts`: an SSN of nine digits gets its dashes in America, a capital at the start of names and addresses, states in capitals, telephone
numbers as (503)555-0101 in America and Canada. Leaving the ZIP code fills city and state when both are empty; with several towns it asks which, and a code that
isn't in the list can be added with the city and state that are typed (`createZipCode`). The arrow in the field has the codes that are used often, and **Edit Zip**: the towns of the
code, each to be used, changed or deleted, and a new one. That is saved at once, on the version that was read when one pressed Edit or Delete; what was typed for the patient stays. Of the races,
declined and other stand alone. That short list is for a practice with `ShowFeatureEhr`; everybody else has the whole list of the CDC with its codes (`listCdcrecs`), as in the Windows
app. Of that one Save refuses what can't be together: declined with another one, and not Hispanic with a Hispanic ethnicity. When the codes aren't loaded, the field says so.

The age stands below the birth date, on the day of death for somebody who died, and with months below 18 years. State and Medicaid State offer the abbreviations that begin as typed. A site shows its place of service and its note; **Add a site** has the fields of its window and gives the patient the new one (`createSite`). A source that refers shows whether it is a patient or a doctor, and its business.

Employers that begin with what is typed show below the field. **Auto** gives the next chart number, **Now** the time of the practice, **Map** opens the address in a new
tab, where the practice has maps on. The responsible party can be any patient. A date of death and a discharge date are times of the practice: they are sent with the offset that its
clocks have on that day, and a day alone is its midnight.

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

After the save, in this order: the appointments that one agreed to delete, the consent for the prescribing service, which is stored only once the service knows of
it, and after another billing type the automations that the practice has set for it. If one of them fails, the patient is saved and a note says what wasn't done. Of the consent it says what is missing: "The patient is saved. The prescribing service
needs more for the consent: …". When texts were turned off, a note says only if the confirming text didn't go.

## What is sent

`save.ts` compares what was read with what stands there, and sends the differences only. With a box "Same for entire family" the API
copies its group to the other members and names them in `MembersChanged`. A box opens ticked wherever all have the same, so it is sent only when somebody has changed one of its fields or has ticked it (`same.ts`). When a
colleague gives a member something else meanwhile, the save is refused, and the page says which box is no longer ticked. Before a box that somebody has ticked goes along, the page reads the family and names who has something
else, and what they would lose.

## A new patient

`startPatient` makes the patient with the status Deleted; the window shows Patient. Save finishes it with `IsNew`, says "The new patient was saved.", and the new patient is the selected one. However it
closes without a save, by Cancel, Esc or another page, `cancelNewPatient` takes it back. Choosing another clinic offers the usual billing type of that clinic.
Somebody new begins in the clinic one works in. Who is kept to clinics chooses among those; the clinic that the patient has stays in the list.
Without `PatientEdit` the page and the window name that permission and ask for nothing. A patient who is deleted, or whom nobody knows, can't be edited: "Selected patient has been deleted by another workstation."


## Add family

Three lines at first, each more with **Child**. Below each line open its other fields: e-mail address, SS#, status, and the billing that is usually everybody's. The second
insurance has a card of its own. Nothing is made before Save, which then says "The family was added." and shows the family.
What was typed in Select Patient before **Add Many** stands in the first line: last name, first name and birth date. It is handed over in memory only.
Where the patients come from another program (HL7, or eClinicalWorks in tight or full mode) the page says so and has no form, as Select Patient doesn't lead here in the Windows app.
**Pick From List** puts the list of the practice's plans in the place of an insurance's card until one is chosen; its carrier, employer and group go into the fields. It is that plan as long as nobody types
something else there; then the save finds or makes one. Without `InsPlanEdit` a plan is only picked, and not typed. Carriers that begin with what is typed stand there with phone and address, as
several may have one name.
**Select Referral** opens the [list of the sources](referrals.md), where one is added or changed too; what was typed for the family stays.

`add-family.ts`. Up to five lines, the first one the guarantor. The last name and the wireless phone of the first line go to the others with a first name as long as they
have no other; provider, billing type, clinic and the insurance go to all. Another clinic brings its usual billing type. The e-mail address never does: each patient has another one, or none. A condition of a
required field holds for the whole family when it holds for one line.

The family is one save, its insurance one more for each of the two. The API's answer has the members by age: they are matched by their numbers, which have the order of
the lines. An insurance that fails is told by the name of its carrier: "The family was added, but not this insurance. Add it in the Family module: …" When its answer was lost, the line says that it may be there.

## Rights

| Permission | For |
| --- | --- |
| `PatientEdit` | The page |
| `ArchivedPatientEdit` | Save and Referred From of an archived patient |
| `PatientBillingEdit` | Billing Type, Included in super family billing |
| `PatPriProvEdit` | A primary provider in place of another one, also through the box for billing and providers |
| `PatientApptRestrict` | Appointment scheduling is restricted |
| `PatientSSNView`, `PatientDOBView` | View |
| `RefAttachAdd` | Referred From, in Add family too |
| `InsPlanEdit` | Typing an insurance in Add family |
| `ReferralAdd`, `ReferralEdit` | Adding and changing a source in Select Referral |
| `RxCreate` | The consent for DoseSpot |
| `Setup` | Add a site |

## Operations

Reading: `getPatientEdit`, `listCdcrecs`, the practice's lists. Saving: `savePatientEdit`, `startPatient`, `cancelNewPatient`, `addFamily`, `coverPatients`, `createRefAttach`. After a change in All referrals: `getPatientReferrals`. On the way: `showPatientField`,
`checkPostalAddress`, `getZipCode`, `createZipCode`, `updateZipCode`, `deleteZipCode`, `createSite`, `getNextChartNumber`, `deleteAppointments`, `shareErxMedicationHistory`.

## Where it does something else

- Nothing that isn't shown is required by the page: Clinic without clinics, and the Medicaid fields where the practice hides them. The API still decides: if it requires
  such a field, the page says so as with any other refusal.
- In Add family a clinic is required of the lines that have a name, and not of empty ones.
- Employers and carriers that begin with what is typed show at once; new names are made by the save, as in the Windows app.
- Add family chooses who is covered in the insurance's card, not with boxes in each line. With the guarantor everybody who has a name is covered, and nobody without.
- Referred From has the sources in a quick list first, only the preferred ones where the practice has set that. **Select Referral** there opens the [list of the sources](referrals.md) with its
  filters, where one is added or changed too; whether it is a patient is asked when one is added. A chosen source is added at once, as there. **All referrals** opens the referrals of the patient, for which
  the Windows app has a double click on the field. What was typed in the form stays with both.
- **Comm** in Add family opens the commlog of the guarantor once the family is saved, beside the family. The Windows app writes it before, without a patient.
- The same question of the API is asked once. If it comes again after a yes, the window stays open.
- Race and ethnicity have no window of their own. Each is a field with the whole list in the order of the tree; beside a race stand its code and what it is below in the tree. Several can be chosen,
  and taken away again.
- Several e-mail addresses are typed in the field itself, a comma between two of them, without a window of its own. Below it stands how many characters are left, as there.
- A site can't be added here under a name that the list has already, as the field names the site by it.
- Before a zip code is deleted, the page asks.

## What it hasn't yet

| Missing | Where it can be done now |
| --- | --- |
