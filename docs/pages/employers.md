# Employers (`employers`)

**Address** `/lists/employers` · **size** S · **phase** 5 · [parity.md](../parity.md#lists)

The employers of patients and insurance plans. The windows are `FormEmployers` and `FrmEmployerEdit`.

**Status.** 2027-01-01. Built. A name is changed in the list itself.

| Rule | Read in |
|---|---|
| A name is needed | `FrmEmployerEdit:55` |
| Combine: two or more that are marked. One says which name stays; the window keeps the first | `FormEmployers:175` |
| Delete: not while a patient or a plan has it. The server names them | `FormEmployers:115` |

**Operations:** `createEmployer`, `getEmployer`, `updateEmployer`, `deleteEmployer`, `combineEmployers`.
