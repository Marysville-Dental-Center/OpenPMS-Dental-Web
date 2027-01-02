# Program links (`program-links`)

**Address** `/setup/program-links` · size M, **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: the list, every link's settings, and the setups that single links had windows for. Cards have [their own page](../parity.md#setup), QuickBooks Online stands under Accounting.

`FormProgramLinks`, `FormProgramLinkEdit`, `FormProgramLinkHideClinics`, `FormProgramLinkOutputFile`, `FormProgramProperty`; of single links `FormErxSetup`, `FormDoseSpotPropertyEdit`, `FormPdmpClientCertificate`, `FormTransworldSetup`, `FormXDRSetup`, `FormPodiumSetup`, `FormClerriSetup`, `FormGmailApiSetup`, `FormMicrosoft365Setup`, `FormMountainside`, `FormEClinicalWorks`, `FormUspsAddressSetup`, `FrmBencoSetup`, `FormAdvertisingPostcardsSetup`.

**New:** one panel for all of them. `programs/windows.ts` says which settings a link has, with their words, checks and questions; a link that isn't there shows its settings as the database calls them.

| | Rule | Read in |
|---|---|---|
| The list | Links that a newer version brings are added, turned off, when somebody with `Setup` opens it. AvaTax, FHIR and Glidewell don't show | `FormProgramLinks:35` |
| Ended services | Say so, and can't be enabled | `ProgramLinksDiscontinued` |
| Delete | Only a link of the practice's own | `FormProgramLinkEdit:430` |
| A clinic | Has the practice's setting until it has its own. A change for the practice goes along to the clinics that had the same | `FormXDRSetup.SaveLocationIdToList`, `ProgramSetting.IsSameAsPractice` |
| Passwords and keys | Never shown, only whether one is saved; blank keeps it. They need `ManageHighSecurityProgProperties` | `SecretReadStatus.NotTold` |
| Kept by the server | Podium's token and Transworld's password go there before the rest; refused, nothing is saved | `FormTransworldSetup:620` |
| Tests | With what is typed, where the vendor's rules allow it: USPS (asked first, it may be billed), PostcardMania (needed before it is turned on), DoseSpot, Transworld, Podium; the monitoring services with what is saved | `testPostalAddressCheck` and others |
| Limited to some clinics | Changes only those clinics' settings | `FormProgramLinkEdit.DisableUIElementsBasedOnClinicRestriction` |
| Hidden clinics | **Show Hidden Clinics** offers them too, as in eRx Setup | `FormErxSetup:177` |
| Hidden for clinics | Counts at once | `FormProgramLinkHideClinics` |
| A new DoseSpot clinic | Is registered with the keys of one that is known; asked first, and never sent twice by itself | `registerErxClinic` |
| DoseSpot by the server | **The server contacts DoseSpot** is the link's setting `DoseSpot Through Service`. While it is off the web app can't ask DoseSpot | `FormErxSetup:132` |
| NewCrop | Who may prescribe, by national provider ID; needs `SecurityAdmin` | `NewCropConfig.SetProviderEnabled` |

**Operations:** `ensureProgramLinks`, `getProgramWhole`, `saveProgramLink`, `deleteProgram`, `setProgramLinkHiddenClinics`, `getSystemProgramLink`, `setSystemProgramLinkCredentials`, `testSystemProgramLink`, `testPostalAddressCheck`, `testPostcardAccount`, `testPdmpSetup`, `importPdmpCertificate`, `testErxClinic`, `registerErxClinic`, `setProviderErxEnabled`.
**Permissions:** `Setup`; `ManageHighSecurityProgProperties` for passwords and keys; `SecurityAdmin` for eClinicalWorks and who may prescribe.

## What is missing

| What | Why |
|---|---|
| The Gmail client secret | The page may not ask that of the API yet; it is entered in the Windows app |
| The diagnostic tool of eClinicalWorks, the test of NewCrop | They reach the other program from one computer |
| A certificate out of a computer's own store | A browser can't read it. It is imported as a file |
| What each link is for, and its last check, in the list | The design shows them; the links say neither |
