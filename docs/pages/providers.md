# Providers (`providers`)

**Address** `/lists/providers` · **size** M · **phase** 6 · [parity.md](../parity.md#lists)

Who treats and who bills: their order, their numbers, their clinics. The windows are `FormProviderSetup`, `FormProvEdit`, `FormProvAdditional` and `FrmProviderIdentEdit`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| Order | Dragged, or `Alt` and the arrow keys. Those that aren't shown keep their places. Not while one searches, and not in a dental school | `FormProviderSetup:150` |
| Alphabetize | People first, then the others, then the hidden ones. Asked, as it can't be undone | `FormProviderSetup:620` |
| Add | The new one takes the place of the first that is marked, otherwise the last one | `FormProviderSetup:330` |
| Patient count | By primary and secondary provider, without deleted and deceased patients | `Providers.RefreshStandard` |
| Move Pri, Move Sec, Reassign | For the marked ones, each asked with the number of patients, deleted and archived ones too. Reassign first says how many patients would get the provider they saw most | `FormProviderSetup:470` |
| Create Users | Only for providers without one; the server makes the names | `FormProviderSetup:560` |
| Edit Provider | Abbreviation needed; SSN or TIN without dashes, and not shown before one asks; who is not a person has no first name; the billing override is somebody who is not a person | `FormProvEdit:520` |
| Hiding one | The server asks: billing provider of the practice or of a clinic, and that the hours ahead go. It refuses for a default provider and for one in an appointment view | `saveProvider` |
| Clinics | All, some, or none. Each clinic can have its own license numbers | `FormProvAdditional` |
| Term Date | In the past: after the save the claims that are still open are shown | `FormProvEdit:760` |

**Operations:** `getProviderWhole`, `saveProvider`, `reorderProviders`, `countPatientsBy`, `movePatientsToProvider`, `reassignPrimaryProviders`, `createProviderUsers`, `listProviderOpenClaims`.
**Permissions:** `ProviderEdit` (in a dental school `AdminDentalInstructors` for an instructor with a user), `ProviderAdd`, `ProviderAlphabetize`, `SecurityAdmin`, `PatPriProvEdit`.

## What is missing

| What | Why |
|---|---|
| Students and instructors: their class, user name and password, adding them | With [Dental Schools](../parity.md) |
| The tab Online Scheduling of a provider: how the free times of their day are released | The rule sets themselves are in [Online Scheduling](online-scheduling.md); the defaults of one provider are set in the Windows app |
| Allow NewCrop eRx Option | Only for practices that still use the older eRx. It stays as it is |
| The EHR key, CDAnet | The Windows app; CDAnet is for Canada |
