# Referrals (`referrals`)

**Address** `/lists/referrals` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

Doctors, patients and other sources. The windows are `FrmReferralSelect`, `FrmReferralEdit` and `FrmCommReferral`. Who referred a patient is on the [Family](family.md) page.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| Who shows | Patients, doctors and others by their boxes; hidden ones when asked for. Preferred Only starts as the practice has set it | `FrmReferralSelect:130` |
| Clinics | It begins with the clinic one works in. All: those of no clinic too, and for somebody who is limited to clinics theirs and those of none | `FrmReferralSelect:150` |
| Add | First: is it a patient? Then the patient's name, address and phones come along. Their number the server takes along itself. One who is a source already is opened | `FrmReferralSelect:250` |
| A patient | What the patient's record has isn't changed here | `FrmReferralEdit:190` |
| Save | A last name is needed. Another one of the same name is asked about. A phone number gets its signs while one types, and one of ten digits is stored without them | `FrmReferralEdit:560` |
| SSN or TIN | Shows when one asks. That of a patient is asked for at the server, which writes down who looked | `showPatientField` |
| Used By Patients | Referred to it, referred by it, and as a custom referral | `listRecordUses` |
| Communications Log | Saved by itself, not with the referral. Anchored ones first, then the newest; one without a note isn't saved. Those of a new source wait until it is saved and go right after it. Auto Note puts one in where the cursor is | `FrmCommReferral:110` |

**From another page** (`openPanel("referrals", { onPick })`): the list with the same filters in a panel. OK takes the marked source, a double click opens it, and one that is added is taken as soon as it is saved, as is a patient who was a source already. Delete asks first. The Windows app marks a new one in the list and waits for OK. [Edit patient](patient-edit.md) has it at Referred From.

In Canada the number is the CDA Number, and the address has Province and Postal Code. Who may not change a source sees it with "Read Only" in the title.

**Operations:** `getReferralWhole`, `getReferral`, `createReferral`, `updateReferral`, `deleteReferral`, `listReferralClinicLinks`, `createCommlogs`, `getCommlog`, `updateCommlog`, `showPatientField`, `getPatient`, `listRecordUses`.
**Permissions:** `ReferralAdd`; `ReferralEdit`, for the communications too; `PatientSSNView`.

## What is missing

| What | Why |
|---|---|
| A patient who is inactive, archived or deceased as a new source | The patient field finds active ones only. In the Windows app |
| Choosing among doctors only | The list for another page offers every kind. In the Windows app Edit Procedure, Edit Claim and the EHR window of a patient take only a doctor from it |
| Quick pastes in the notes | They are only kept in Setup so far |
| E-mail Trust for Direct | With direct messaging, in the Windows app. What is stored stays |
| Merge Referrals | In Tools > Misc Tools |
