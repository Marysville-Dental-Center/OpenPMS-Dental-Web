# Discount plans (`discount-plan`)

**Address** `/insurance/discount-plans`, with `?hidden=1` · **size** S · **seen in** phase 5, **complete in** phase 5 · [parity.md](../parity.md#family)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/insurance-plans`). Which plan a patient has, and from when, is in [patient-insurance.md](patient-insurance.md#discount-plan).

The practice's own plans for members: a fee schedule, the type of adjustment that the discount posts as, and limits. Files in `OpenPmsDental/Forms/` of the Windows app.

## What it shows

| | Rule | Read in |
|---|---|---|
| The list | Description, fee schedule, adjustment type, number of patients. Hidden ones only on request, and then last | `FormDiscountPlans`, `FillGrid`, `DiscountPlanComparer` |
| One plan | Also its number, the annual maximum, seven limits for how many in a year, and a note. Nothing in a field is no limit, which is stored as -1 | `FormDiscountPlanEdit`, `FormDiscountPlanEdit_Load` |
| Patients | Who has it, by name; of more than 10,000 the first ones | `FormDiscountPlanEdit`, `ReadPatients`; `FormPatientListDiscount` |

## What staff do

| To do | Rule | Read in |
|---|---|---|
| Add, change | `InsPlanEdit`. Description, fee schedule and adjustment type are needed. Only the types for discount plans can be chosen (their value is `dp`) | `FormDiscountPlanEdit`, `butSave_Click` |
| Hide | With patients on it a question: they keep the plan, and nobody else can get it | `FormDiscountPlanEdit`, the box Hidden |
| Merge | `InsPlanEdit` | `FormDiscountPlans`, `butMerge_Click` |

A plan is never deleted, except when it is merged into another.

## Operations

`listDiscountPlans`, `getDiscountPlan`, `createDiscountPlan`, `updateDiscountPlan`, `listDiscountPlanPatients`. A new plan sends every member, a change only what was changed. Merging: [merge.md](merge.md).

## Where each old function is

| Old | New |
|---|---|
| Discount Plans | The page |
| Discount Plan Edit | A panel beside it |
| The box with the patients, List Patients | **List Patients** in the panel. The names are read only then, and each opens that patient's insurance |
| Merge | Opens [Merge](merge.md), with the plan that is marked as the one that goes |
| Choosing a plan for a patient | In the patient's insurance |

## Differs from the window, on purpose

| What | Why |
|---|---|
| Without the permission nothing can be typed | In the window the limits and the note can, and then not be saved |

**Tablet:** the same list. **Phone:** not made for it.

**Missing:** nothing.

## Related

[patient-insurance.md](patient-insurance.md) · [merge.md](merge.md) · [insurance-plans.md](insurance-plans.md)
