# Ortho Case (`ortho-case`)

One fee for a whole treatment: who pays which part of it, and what banding, each visit and the debond cost once they are completed. It opens from the list Ortho Cases in [the account](account.md): a double click on a case, or **Add
Ortho Case** while none is active.

**Status.** 2027-01-01. The Windows app's windows are read (`FormOrthoCase`, `FormProcBandingSelect`). Built in `web/src/modules/account/ortho-cases`, against made-up answers.

**Address** `/patients/{PatNum}/ortho-case`, with `?case=` and the number of a case that is stored. It needs `AccountModule`; a payment plan is chosen with `PayPlanEdit`.

| File | What it knows |
|---|---|
| `case.ts` | What one field does to the others, what is done and what is left, the steps, what has to be right, what is sent |
| `saves.ts` | The saves |
| `pages/ortho-case.tsx` | The page |

| Card | What |
|---|---|
| Fee Details | The fee and its portions. With one insurance the rest goes into the other field. Of a stored case also what is completed and what remains, shared out like the fee |
| Procedures | Banding, each planned visit, debond, with the day on which it was completed |
| Dates | Transfer or banding procedure (a planned one with a code of `OrthoBandingCodes` and no discount), banding and debond |
| Procedure Breakdown | The amounts of banding, all visits and debond, also in percent. What is no amount, percent or day stays as it was typed, and Save names the field |
| Visit Details | How many visits, and one visit's amount; one follows from the other |
| Payment Plan | The plan that pays the case: a link once there is one, else the patient's plans to choose from. **New payment plan** of a stored case begins with its completed procedures and leads back here, where the plan is chosen and goes to the case with Save |

Nothing can be entered before the banding procedure is chosen or **Is Transfer** is checked. Another fee clears its parts, and another part clears the visits, as in the Windows app. **Once a procedure is completed** only the
debond date changes. A case that isn't active is only shown.

| What | Operation | To know |
|---|---|---|
| Open | `getOrthoCaseEdit`; `listProcedures` for the banding; `getAccountModule` for a second insurance and the plans | `RowETag` is the version for the saves |
| Save | `saveOrthoCase`, version | The whole case |
| Detach Selected | In the same save | The selected procedure with all after it, after a question. To detach the banding is to delete the case. When the debond is detached, the expected date shows again |
| Close Case | `saveOrthoCase` with `IsClosed` | As soon as one procedure is completed, after a question |
| Delete | `deleteOrthoCase`, version | Only an active case. Procedures, plans and estimates stay |
| Make Active | `activateOrthoCase` | In the account. What the API warns of shows |

Parts that don't add up to the fee are said below them while one types, and again at Save.

Auto Ortho's fee and next claim date (`FormOrthoPat`), and its placement date and months, are [in the account](account.md).
