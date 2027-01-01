# Postcards (`postcards`)

**Address** `/postcards`, with `?clinic=` in a practice with clinics · **size** M · **phase** 7 · [parity.md](../parity.md#manage)

A mailing to patients through the practice's own account at the postcard vendor. The windows are `FormAdvertisingPostcardsSend` and `FormAdvertisingPatientList`.

**Status.** 2027-01-01. Built, with tests, in `web/src/modules/manage/postcards`, but for what stands under [What is missing](#what-is-missing).

| What | Rule | Code |
|---|---|---|
| Who | `Advertising`, and the program link PostcardMania has to be on. Without an account, or without a recorded agreement with the vendor, the page says so, and nothing of a patient goes out | `PostcardsPage.tsx` |
| Select Patients | By age, visits, contact method, status and billing type. Only those with a whole address in the United States are listed. Names and addresses are in the memory of the page only | `SelectPatients.tsx`, `postcards.ts` |
| Recipients | The server counts the cards by the addresses that are stored now, with one card for each patient or for each household | `PostcardsPage.tsx` |
| Check addresses | The vendor is asked which it can deliver to. The others are named, and taken out after a question | `PostcardsPage.tsx` |
| Design | The vendor's own editor opens in a window of its own. Only addresses with `https` are opened. The vendor's picture opens in a window too, as the page loads nothing from elsewhere | `PostcardsPage.tsx`, `NewDesign.tsx` |
| Estimate | Buys nothing. Any change of the mailing makes it void, and so do its last five minutes | `postcards.ts` |
| Place order | **This buys.** First the price, then a question with the receivers, design, class, day, total, and whether the account is a test one | `PostcardsPage.tsx` |
| A lost answer | The button says **Place order again**: the same order goes out with the same key, without another price, so it is never bought twice. Going on with another mailing is asked first | `PostcardsPage.tsx` |
| In doubt | When the vendor gave no clear answer, the order stands first under Recent Orders with **Settle...**: the server looks for it, and only when it isn't found a person says whether it is there, or has it sent again under the same reference. Any other order asks first as long as one is in doubt | `Orders.tsx` |
| Cancel order | While the vendor has it as pending, after a question | `Orders.tsx` |

**Operations:** `getPostcards`, `listPostcardDesigns`, `openPostcardDesign`, `listPatientsForMailing`, `checkPostcardRecipients`, `getPostcardCheck`, `estimatePostcards`, `orderPostcards`,
`listPostcardOrders`, `cancelPostcardOrder`, `resolvePostcardOrder`.

## What is missing

| What | Why |
|---|---|
| A query of one's own for the patients | Queries in SQL stay with the Windows app |
| More than 50,000 patients at once | The Windows app divides them into several orders. Here one chooses fewer |
| PostcardMania Setup | In Setup > Program Links |
| A server that isn't set up to ask the vendor | Then the Windows app asks it itself. A browser can't, and the page says so |
