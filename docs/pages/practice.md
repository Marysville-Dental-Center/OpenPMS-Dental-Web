# Practice (`practice`)

**Address** `/setup/practice` · **size** S · **phase** 6 · [parity.md](../parity.md#setup)

Name, addresses, defaults and bank of the practice: `FormPractice`. A page of settings, made and saved like those of [Preferences](setup.md#preferences), and found with the same search.

**Status.** 2027-01-01. Built.

| | Rule | Read in |
|---|---|---|
| Telephone numbers | Ten digits or blank. A number with fewer is refused; the window makes it blank without a word | `FormPractice:130`, `TelephoneNumbers` |
| Default Provider | There is always one, and they need a fee schedule | `FormPractice:160` |
| Default Insurance Billing Provider | The default provider, whoever treats, or one certain provider | `FormPractice:95` |
| Default Proc Place Service | Only with public health | `FormPractice:85` |
| Practice is Medical | Not where eClinicalWorks is on in tight or full mode | `FormPractice:34` |
| Bank | Isn't among the lists that everybody has: it is read and saved by itself | `FormPractice:60` |

**Operations:** `listPreferences`, `savePreferences`. Right: `Setup`.

**Left out:** the routing and the address of the bank (`BankRouting`, `BankAddress`), which the window shows in Switzerland only. Nothing reads them any more: they stood on an
older printed statement, and today's comes from a layout of the practice.
