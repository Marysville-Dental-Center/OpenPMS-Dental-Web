# Setup wizard (`setup-wizard`)

**Address** `/setup/wizard`, a step `?step=providers` · size M, **phase** 7 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: `FormSetupWizard`, `FormSetupWizardProgress`. What a practice sets up first, with whether each needs input. A step shows the page of Setup itself, so that nothing is entered differently here.

| | Rule | Read in |
|---|---|---|
| Steps | Basic Features, Providers, Employees, Fee Schedules, Clinics where the practice uses them, Operatories, Practice Info, Definitions | `FormSetupWizard.FillListSetupItems` |
| Needs Input | None is there, or one that isn't hidden lacks something. The list says which. A dentist also needs a suffix and an NPI; whose specialty is hygienist, assistant, labtech, other, notes or none isn't one | `SetupWizard.ProvSetup`, `.EmployeeSetup`, `.ClinicSetup`, `.OperatorySetup` |
| Fee Schedules | Each that isn't hidden has a fee | `SetupWizard.FeeSchedSetup` |
| Optional | Basic Features, Definitions | `SetupWizard` |
| Next | Not while something is missing, and it says what: here also a clinic's city, state and ZIP, a name other than "Default", the practice's phone and fax with ten digits, and a fee schedule of its provider | the controls of each step, `IsDone` |
| Skip | Goes on all the same | `butSkip_Click` |
| Definitions | The fifteen categories that most practices look at | `UserControlSetupWizDefinitions` |

The step stands in the address, so the button Back of the browser works, and one can go on later.

**Operations:** those of the pages shown, `listEmployees`, `listFees`.
**Permission:** `SetupWizard`; `ShowFeatures`, `ProviderEdit`, `ClinicEdit` and `DefEdit` for their steps.

## What is different

| In the Windows app | Here |
|---|---|
| A page before and one after each step | What the step is for stands above it; the list at the left says what is done |
| Set Up Selected, for several | Each has its button, and at the left any step can be chosen |
| Steps without a permission are left out with a message | They stay, and name the permission |
| Printer/Scanner | The browser prints, and the computer's helper has its own setup |
| A provider's SSN or TIN counts as missing | Only the provider's own panel knows it, so it doesn't count here |
