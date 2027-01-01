# Insurance carriers (`carriers`)

**Address** `/lists/carriers` · **size** M · **phase** 5 · [parity.md](../parity.md#lists)

The windows are `FormCarriers`, `FormCarrierEdit` and `FormCarrierCombine`.

**Status.** 2027-01-01. Built, but for what stands at the end. The server finds by a part of the name, of the electronic ID, or by the digits of the phone number.

| Part | Rule | Read in |
|---|---|---|
| Add | Starts with the name and the phone number that one has searched for, and is found by them afterwards | `FormCarriers:330` |
| Edit | A name is needed. A tax ID has nine digits; one that was stored otherwise stays until somebody changes it | `FormCarrierEdit:330` |
| Preauthorization | Codes and ranges, without spaces or empty entries, each once. A code that the practice doesn't have is asked about. A code of the list can be picked; it goes to the end, unless it is there | `CarrierPreAuths.Check` |
| Consolidate Ortho Ins Payments | The first choice says what the preference is now | `FormCarrierEdit:75` |
| Payer | While the API is the usual clearinghouse for dental claims: how the claims go, and the payer, which opens over the carrier. A carrier without one says how it gets one | `FormCarrierEdit.Payer`, `OpenPmsApiCarrierPayer` |
| In Use By | The subscribers of its plans | `listRecordUses` |
| Delete | Not while a plan uses it or the history of sent claims names it | `deleteCarrier` |
| Combine | One says which carrier stays. Then the page names in what the others differ, and asks. A blank text of theirs is no difference | `FormCarriers.VerifyCarrierCombineData` |

**Operations:** `listCarriersShown`, `getCarrier`, `createCarrier`, `updateCarrier`, `deleteCarrier`, `combineCarriers`, `listRecordUses`, `listClearinghousePayers`, `getClearinghousePayer`,
`updateClearinghousePayer`.
**Permissions:** `CarrierCreate`, `CarrierEdit`, `InsCarrierCombine`; one of `ClaimSend`, `ClaimView` and `InsuranceVerification` for the payer.

## What is missing

| What | Why |
|---|---|
| CDAnet, and the import of Itrans | For Canada. What is stored stays as it is |
