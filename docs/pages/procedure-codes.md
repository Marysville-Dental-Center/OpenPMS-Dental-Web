# Procedure codes (`procedure-codes`)

**Address** `/lists/procedure-codes` · **size** L · **phase** 6 · [parity.md](../parity.md#lists)

All codes by category, with the fees of up to three schedules side by side. The windows are `FormProcCodes`, `FormProcCodeEdit` with `FormProcCodeEditMore`, `FormFeeEdit` and `FormProcCodeNoteEdit`,
and `FormProcCodeNew`.

**Status.** 2027-01-01. Built, but for what stands at the end.

| Part | Rule | Read in |
|---|---|---|
| The list | By category in the order of the definitions, or by code; what it begins with is the preference. One field looks in description, abbreviation and code. Hidden categories only when asked, and whether that is the usual is a preference | `FormProcCodes2:470` |
| Which fee shows | That of the clinic and provider; else the provider's, the clinic's, everybody's. A global schedule has one for all. Its color says whose it is | `FeeCache:150`, `Fees.GetFee` |
| Fees as of | The fees in effect on a day. Typed there on another day than today, a fee begins on that day and the one before stays | `FormProcCodes2:640` |
| Typing a fee | Saved on leaving the field, with the way back in the notice. Blank deletes the fee of this clinic and provider; where the one shown is somebody else's, it says instead that here there is none | `FormProcCodes2:690` |
| Schedule groups | One chooses a group in the place of a clinic, and its clinics follow. A clinic that belongs to one can't have a fee typed by itself | `FormProcCodes2:670` |
| Who may | `FeeSchedEdit`; `ProviderFeeEdit` for a provider's; whoever is restricted to clinics only for those, and global schedules | `FeeL:80` |
| Edit Procedure Code | The medical and the substitution code must be there; four ICD-10 codes at most, and one that the list lacks is only said; paint text for `Text` and `TextBelow`; & Tooth Range for an arch or a quadrant | `FormProcCodeEdit:560` |
| Notes of providers | The note and time of one provider in the place of the usual ones, for completed and for planned procedures, each saved by itself | `FormProcCodeNoteEdit` |
| Fees of a code | The default of each schedule, and those of a clinic or provider with the day from which they go | `FormProcCodeEditMore` |
| Audit Trail of a code | The lines about its fees, above its panel, which shows again when one closes them | `FormProcCodeEdit:383` |
| New | A kind fills in the rest. Codes have at most 15 characters, without commas and hyphens | `FormProcCodeNew` |
| Import, Export | The file of the Windows app, each can read the other's. Codes that are there stay as they are; the default provider isn't in it | `FormProcCodes2:1010` |

| D Codes from a file | A licensed code file of the practice, a table or XML. Columns by their heads or in the usual order. New codes come into the file's category, else the one that most codes of their block have; descriptions become the file's, a missing abbreviation is filled in, removed codes go into the hidden category Obsolete. New codes bring their time units; where those are no number, a warning names the row and the rest of it is taken. It says beforehand what it will do, and from October 30 on that next year's codes aren't valid yet | `FormProcTools.RunCodeImport`, `ProcCodeImports` |
| N Codes | 27 codes for visits without a fee, in the category No Fee. Those that are there stay | `FormProcTools.butRun_Click`, `NoFeeProcCodes` |

**Operations:** `listFees`, `saveFees`, `getProcedureCode`, `getRecordAuditTrail`, `createProcedureCode`, `updateProcedureCode`, `getProcCodeNote`, `createProcCodeNote`, `updateProcCodeNote`, `deleteProcCodeNote`,
`listFeeSchedGroups`, `listFeeSchedNotes`, `listIcd10s`, `applyProcedureCodeImport`, `clearTCodes`, `savePreferences`.
**Permissions:** `ProcCodeEdit` for codes, Export and the Audit Trail of a code; with `SecurityAdmin` for the tools, with `DefEdit` for Import; `DefEdit` for the categories; `FeeSchedEdit` and `ProviderFeeEdit` for fees; `Setup` for the preference.

**Changed from the Windows app.** One menu for the clinic, group and provider of a column. A code opens beside the list, to read only without the permission. Notes of providers are edited in the panel.

**Not here yet.** Of the Tools the defaults of the list to add procedures quickly in an appointment: the server has no operation for them, and the list is in Setup > Definitions. CDA Codes and Other Procedure Codes are for Canada. T Codes are in the menu here; the
defaults of auto codes, code groups and buttons stand [with those](setup-chart.md). InsPlans Overrides is a link to the plans, which have it. Is Lab Fee and Time Units are only for
Canada. An import leaves the codes that are there already to the server, which counts them.
