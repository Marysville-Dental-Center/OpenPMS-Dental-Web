# Referrals (`referrals`)

**Address** `/lists/referrals` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

Doctors, patients and other sources. The windows are `FrmReferralSelect`, `FrmReferralEdit` and `FrmCommReferral`. Who referred a patient is on the [Family](family.md) page.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| Who shows | Patients, doctors and others by their boxes; hidden ones when asked for. Preferred Only starts as the practice has set it | `FrmReferralSelect:130` |
| Clinics | One without a clinic is offered in all. Somebody who is limited to clinics sees theirs, and those of none | `FrmReferralSelect:150` |
| Add | First: is it a patient? Then the patient's name, address and phones come along. One who is a source already is opened | `FrmReferralSelect:250` |
| A patient | What the patient's record has isn't changed here | `FrmReferralEdit:190` |
| Save | A last name is needed. Another one of the same name is asked about. A phone number of ten digits is stored without its signs | `FrmReferralEdit:560` |
| SSN or TIN | Shows when one asks. That of a patient is asked for at the server, which writes down who looked | `showPatientField` |
| Used By Patients | Referred to it, referred by it, and as a custom referral | `listRecordUses` |
| Communications Log | Saved by itself, not with the referral. Anchored ones first, then the newest; one without a note isn't saved | `FrmCommReferral:110` |

**Operations:** `getReferralWhole`, `getReferral`, `createReferral`, `updateReferral`, `deleteReferral`, `listReferralClinicLinks`, `createCommlogs`, `getCommlog`, `updateCommlog`, `showPatientField`, `getPatient`, `listRecordUses`.
**Permissions:** `ReferralAdd`; `ReferralEdit`, for the communications too; `PatientSSNView`.

## What is missing

| What | Why |
|---|---|
| Communications of a new source before it is saved | They are added after the save |
| The number of a patient who becomes a source | With the server after 1.0.0 |
| E-mail Trust for Direct | With direct messaging, in the Windows app. What is stored stays |
| Merge Referrals | In Tools > Misc Tools |
| Calling a number | With the softphone |
