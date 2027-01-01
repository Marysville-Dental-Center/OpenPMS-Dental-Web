# Online scheduling (`online-scheduling`)

**Address** `/setup/appointments/online` · size L, **phase** 6 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: `FrmSchedulingRules`, `FrmSchedulingRuleEdit`. The rule sets by which patients book on the website; the one that is open stands below the list, its tabs are the list at its left.

| | Rule | Read in |
|---|---|---|
| Opened | As it is stored at that moment; a save over somebody else's change is refused | `SchedulingRulesClient.GetFresh` |
| Saved | Only the parts that differ. What the page doesn't show, the providers' defaults for releases and the number of preferred times, stays | `SchedulingRuleLogic.ToUpdate`, `AddPartNulls` |
| What is wrong | The first thing, with its part, which then comes up. Each needs operatories, visit types and days; the Windows app asks for them only of an enabled one, the server of any | `SchedulingRuleLogic.Check` |
| Lengths | As h:mm; one with seconds that another program wrote stays until somebody changes it | `SchedulingRuleLogic.FromApiDuration` |
| Breaks, times, codes | `12:00-13:00, 15:00-15:30`; `Mo-Fr 08:00-12:00; Sa 09:00-12:00`; codes and ranges, where a single code has to exist | `ParseBreaks`, `SchedulingReleaseRulesLogic.ParseWindows`, `ParseProcCodes` |
| Enabled | Also in the list, at once. The server refuses a second enabled one for the same clinic and the same people | `updateSchedulingRule` |
| Delete | Asked about, as online booking stops for those whom it covered | `FrmSchedulingRules:230` |

**Operations:** `listSchedulingRules`, `getSchedulingRule`, `createSchedulingRule`, `updateSchedulingRule`, `deleteSchedulingRule`, `getTaskListTree`.
**Permission:** `PatientServicesSetup`.
