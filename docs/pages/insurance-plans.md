# Insurance plans (`insurance-plans`)

**Address** `/insurance/plans`, with `?code=` for how each plan bills one procedure code · **size** M · **seen in** phase 5, **complete in** phase 5 · [parity.md](../parity.md#family)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/insurance-plans`). One plan is [insurance-plan.md](insurance-plan.md).

The practice's insurance plans: to find one, to combine two, to move the subscribers of one to another, and to hide those that nobody has. Files in `OpenPmsDental/Forms/` of the Windows app.

## What it shows

| | Rule | Read in |
|---|---|---|
| Columns | Employer, carrier with phone, address and electronic ID, group number and name, whether claims aren't sent electronically (noE), subscribers, in network (PPO, flat copay, capitation), Trojan ID with that program link | `FormInsPlans`, `DrawGrid` |
| Filters | A part of the employer, carrier, group name, group number, plan ID or Trojan ID; also the hidden ones | `FormInsPlans`, `FillGrid` |
| Order | By employer or by carrier | `FormInsPlans`, `radioOrderEmp` |
| How many | 200 at first, then all | `FormInsPlans`, `butGetAll_Click` |
| With a code | The plan's override of **Do not usually bill to Ins** for that code | `FormInsPlansOverrides`, `DrawGrid` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Open a plan | Double click | `FormInsPlans`, `gridMain_CellDoubleClick` |
| Combine | `InsPlanMerge`; several at once into one of them | `FormInsPlans`, `butMerge_Click` |
| Hide Unused | `InsPlanEdit`. Counts first, says so when there are none, then asks | `FormInsPlans`, `butHide_Click` |
| Move Subscribers | `InsPlanChangeSubsc` | `FormSubscriberMove` |
| Don't Bill, Bill To Ins, Delete | For the plans that are marked, after a question with their number | `FormInsPlansOverrides`, `UpsertNoBillInsOverrides`, `butDelete_Click` |

## Operations

`listInsPlansShown`, `countUnusedInsPlans`, `hideUnusedInsPlans`, `setInsPlanPreferences`. Combining and moving have their own, in [Merge](merge.md) and [Tools](tools.md).

## Where each old function is

| Old | New |
|---|---|
| The boxes of the filter | The same, above the list. What is typed stays on the page: a group's name may be that of a person, so it is in no address |
| Get All | **Get All** below the list. With more than 1,000 plans they come 1,000 at a time |
| Combine | **Combine** for two that are marked: it opens [Merge](merge.md), with the plan that has more subscribers as the one that stays. There both stand beside each other, and can be changed round |
| Hide Unused | Behind "…" |
| Move Subscribers | Behind "…" and in the menu of a plan: it opens in [Tools](tools.md) with that plan |
| Insurance Plans Overrides, from a procedure code | The same list with `?code=`, and its three buttons for the plans that are marked |
| Select All | The box at the head of the list |
| Address, Zip and noE | Show when somebody asks for them at the head of a column |

## Differs from the window, on purpose

| What | Why |
|---|---|
| Two plans are combined at a time, not several | The page shows what is different between the two before anything is deleted |
| The Trojan filter stays hidden without that program link | As in the window |

**Tablet:** employer, carrier, group number, subscribers. **Phone:** not made for it.

**Missing:** nothing.

## Related

[insurance-plan.md](insurance-plan.md) · [merge.md](merge.md) · [discount-plan.md](discount-plan.md)
