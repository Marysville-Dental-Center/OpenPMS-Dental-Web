# Referrals (`referrals`)

**Address** `/lists/referrals` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

Doctors, patients and other sources. The windows are `FrmReferralSelect`, `FrmReferralEdit` and `FrmCommReferral`. Who referred a patient is on the [Family](family.md) page.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| Who shows | Patients, doctors and others by their boxes; hidden ones when asked for. Preferred Only starts as the practice has set it | `FrmReferralSelect:130` |
| Clinics | It begins with the clinic one works in. All: those of no clinic too, and for somebody who is limited to clinics theirs and those of none | `FrmReferralSelect:150` |
| Add | First: is it a patient? The field finds active ones; **Select Patient** has the whole search, for one who is inactive, archived or deceased too. Then the patient's name, address and phones come along. Their number the server takes along itself. One who is a source already is opened | `FrmReferralSelect:250` |
| A patient | What the patient's record has isn't changed here | `FrmReferralEdit:190` |
| Save | A last name is needed. Another one of the same name is asked about. A phone number gets its signs while one types, and one of ten digits is stored without them | `FrmReferralEdit:560` |
| E-mail Trust for Direct | An address that is newly trusted is looked up first (`trustEmailCorrespondent`, needs `EmailSend`). Without a certificate nothing is saved, and the page says what to do | `FrmReferralEdit:478` |
| SSN or TIN | Shows when one asks. That of a patient is asked for at the server, which writes down who looked | `showPatientField` |
| Used By Patients | Referred to it, referred by it, and as a custom referral | `listRecordUses` |
| Communications Log | Saved by itself, not with the referral. Anchored ones first, then the newest; one without a note isn't saved. Those of a new source wait until it is saved and go right after it. Auto Note puts one in where the cursor is | `FrmCommReferral:110` |

**From another page** (`openPanel("referrals", { onPick })`): the list with the same filters in a panel. OK takes the marked source, a double click opens it, and one that is added is taken as soon as it is saved, as is a patient who was a source already. Delete asks first. The Windows app marks a new one in the list and waits for OK. [Edit patient](patient-edit.md) has it at Referred From. With `doctorsOnly` only a doctor is taken: [EHR](ehr.md) has it at Medication Reconcile. Edit Claim and Edit Procedure offer the doctors in a field of their own.

In Canada the number is the CDA Number, and the address has Province and Postal Code. Who may not change a source sees it with "Read Only" in the title.

**Operations:** `getReferralWhole`, `getReferral`, `createReferral`, `updateReferral`, `deleteReferral`, `listReferralClinicLinks`, `createCommlogs`, `getCommlog`, `updateCommlog`, `showPatientField`, `getPatient`, `listRecordUses`, `trustEmailCorrespondent`.
**Permissions:** `ReferralAdd`; `ReferralEdit`, for the communications too; `PatientSSNView`; `EmailSend` to trust an address.

## What is missing

| What | Why |
|---|---|
| Quick pastes in the notes | They are only kept in Setup so far |
| Merge Referrals | In Tools > Misc Tools |
