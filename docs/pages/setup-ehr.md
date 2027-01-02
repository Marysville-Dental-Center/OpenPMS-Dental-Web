# Setup of EHR (`setup-ehr`)

**Address** `/setup/ehr`, with `?view=` · **size** M · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/setup/ehr`), but for what stands [at the end](#what-is-missing). How a list of settings works: [Setup](setup.md).

The rules of decision support and the other settings of the electronic health record. Files in `OpenPmsDental/Forms/` of the Windows app.

## The parts

| Part | What it is | Read in |
|---|---|---|
| **CDS Triggers** | The practice's rules. Each has conditions, how many of them must be met, instructions and a source | `FormCdsTriggers`, `FormCdsTriggerEdit`, `FormCDSILabResult` |
| **CDS Users** | Who sees rules, of which kind, and who may change them | `FormCDSSetup` |
| **EHR Settings** | Alerts of prescriptions, stage, summaries of care, Emergency Now, the default codes of encounters and pregnancy, the check of the clock; and encounters for days that are over | `FormEhrSettings`, `FormEhrTimeSynch`, `FormEncounterTool`, `FormEhrSetup` |
| **Reminder Rules** | What a patient is to be reminded of, by a problem, medication, allergy, age, gender or lab result | `FormReminderRules`, `FormReminderRuleEdit` |
| **Educational Resources** | An address to read for a problem, a medication, tobacco or a lab result | `FormEduResourceSetup`, `FormEduResourceEdit` |
| **Vaccine Def**, **Drug Manufacturer**, **Drug Unit** | Three short lists | `FormVaccineDefSetup`, `FormDrugManufacturerSetup`, `FormDrugUnitSetup` |
| **Provider Keys** | Who reports, by year. The key is only kept | `FormEhrProviderKeys`, `FormEhrProviderKeyEdit` |
| **Internal OID Registry** | The practice's root and the numbers below it | `FormOIDRegistryInternal` |

Allergies are in [Clinical lists](list-clinical.md), the code systems and their import in [Code systems](code-systems.md), and Inbound Email is E-mail Addresses in [Setup of the office](setup-manage.md).

## A trigger

Conditions stand below each other, each with its category and code system, and each can be taken away. A problem brings its number and all its codes, a medication its RxNorm code too. Ages and measures are written with a
sign, as `<18` or `>=27.5%`. Of the genders there is one condition that names them all. The database has each kind as one text of words with a space on both sides, and the page writes them in the same way; only the texts
that changed are sent.

**Who may:** whoever has Security Admin, or Edit CDS in their line of CDS Users. Instructions and bibliography are for those with Source. When somebody who may change them looks at the list, the measures of the EHR get a line
with the number of rules. In the Windows app the line comes when the window is closed.

**EHR Settings** need Setup, and for the alerts of prescriptions, the stage and the two default codes Security Admin too.

**Where they show:** before a problem, a medication, an allergy, a lab result or a vital sign is saved, in [Medical](medical.md), [Labs](labs.md) and the prescriptions.

## Operations

`listEhrTriggers` and its four saves, `listCDSPermissions`, `saveCdsPermissions`, `createEhrMeasureEvent`; `listReminderRules`, `listEduResources`, `listEhrProvKeys` and their saves; the saves of vaccines, manufacturers and units;
`listOIDInternals`, `saveOidInternals`; `createEncountersFromProcedures`; the preferences.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| A condition can be taken away | In the window only the whole rule can be deleted |
| The address of a resource has to be one of the web | It is opened with a click, so nothing may stand there that runs |
| A manufacturer, unit, reminder or trigger is deleted after a question | In some of the windows at once |
| The server says whether the clock is right | A page can't ask a time server, and doesn't set the clock of a computer |

## What is missing

| What | Why |
|---|---|
| The list of recommended codes for encounters and pregnancy | They are worked out in the Windows app from the imported value sets. Here a code is sought in the imported code systems, or picked from the procedure codes |
| Vaccines as a condition of a rule | The Windows app can't add them either. Those that are there stay |

**Tablet:** the same. **Phone:** not made for it.

## Related

[setup.md](setup.md) · [medical.md](medical.md) · [ehr.md](ehr.md)
