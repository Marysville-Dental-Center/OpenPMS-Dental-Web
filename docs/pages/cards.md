# Saved cards, and charging a card (`cards`, `card-entry`)

Saved Cards is opened with **Cards** under **...** in [the account](account.md), and shows which cards a patient has here and what each is charged by itself. The panel **Card** charges one, gives the money back, or
voids a charge; it opens in [a payment](payment.md).

**Status.** 2027-01-01. The Windows app's windows are read (`FormCreditCardManage`, `FormCreditCardEdit`, and the card part of `FormPayment`). Built in `web/src/modules/account/cards`, against made-up answers. **No card
company was ever asked, nor was CareCredit**: charges, returns, voids and CareCredit's pages have only been seen with made-up answers. It isn't tried with the API's trial server yet.

**Address** `/patients/{PatNum}/cards`. It needs `AccountModule`. Charging needs `PaymentCreate` by the day of the payment; for a stored payment `PaymentEdit`.

## No card number in the page

| Rule | How |
|---|---|
| Nobody types a card number here | There is no field for one. Edit takes the last four digits only, and refuses more as one types |
| The page never gets a card's token | It offers only what the server sends to the card company itself (`RunBy` `Server`). If the API answers that a workstation has to do it, nothing is run |
| The number is typed at the terminal or on the card company's own page | That page opens in a tab of its own, at the address that the API gives, and only if it is `https` |
| Nothing of it stays in the browser | The address of the page is in memory only, as is a signature, which is passed on once |

## Files

| File | What it knows |
|---|---|
| `cards.ts` | What a card is, its recurring charge in words, the next one, what a save sends, who is asked before |
| `EditCard.tsx` | Credit Card Edit, and Reuse Existing Card |
| `saves.ts` | The saves of cards |
| `companyType.ts` | The payment type that the setup of a card company gives a charge, by clinic |
| `charge.ts` | The ways to charge a card, what is sent, what the answer is called |
| `useCardRun.ts` | One transaction from its start to its end |
| `openCharges.ts` | What may still go through for a patient, before a card or CareCredit is begun |
| `CardEntry.tsx`, `signature.ts` | The panel Card; the picture of a signature |

## Saved Cards

Each card with its last four digits, its expiration, who holds it, its clinic where there are clinics, and its recurring charge. Up and Down change the order; the first one is charged first, so among several each has its number.

| What | Operation | To know |
|---|---|---|
| The cards, and the plans that one can pay | `listCreditCards` with `WithPayPlans` | Cards of the patient portal aren't shown, as in the Windows app |
| One card | `getCreditCard` | It has the version for the save |
| Save | `updateCreditCard`, version | Only what was changed, so a change by the recurring charges stays |
| Reuse Existing Card | The same, or `createCreditCard` with `CopyOfCreditCardNum` | A card that has a recurring charge is there once more, for a second one |
| Add Procedure | | If another active card of the patient pays the added procedure already, the field names that card, as the patient would be charged twice. At Save the server asks about it (`procedure_on_other_card`; `FormCreditCardEdit:517` asks as it is added) |
| Delete | `deleteCreditCard`, version | With `AtProcessor` where the card company has to remove it. If it doesn't, or nobody can tell, a person decides whether it is deleted here all the same |
| What stays as the card company has it | | With PayConnect the expiration, with PaySimple the zip too: with another one the card could not be charged any more |
| Another expiration | `updateCreditCard` with `AtProcessor` | The same, for X-Web and Global Payments V1 |
| Up, Down | `setCreditCardOrder` | With all cards, also those that aren't shown |
| Move To Patient | `moveCreditCard`, version | Not with a recurring charge |
| Add New Card | A card transaction `SaveCard` on the page of Global Payments V1 | With `StoreCCnumbers` a card without a card company is written down: four digits and the expiration |

A new card, also one that is there once more, belongs to the clinic one works in, or to none at the headquarters. As long as that clinic isn't known no card is saved, and the page says why.

A card that X-Charge holds can only be deleted, or get another expiration, in the Windows app: its program runs on one computer.

## Charging a card

**Charge card...** in a payment. The payment is checked as Save checks it, and goes along with the start. **With the approval the server writes the payment**, so nothing is saved here afterwards.

| Step | Operation | To know |
|---|---|---|
| Which ways there are | `getCapabilities`, `listPayTerminals` | By the features on `/cardtransactions`. A terminal must be of just this clinic |
| What is open | `listOpenCardApprovals` | Before a charge, a return or a void: a card of this patient that was approved and is on no payment yet. Then nothing is run until that is settled in [Card Transactions](card-transactions.md). If it can't be read, nothing is run either |
| Start | `startCardTransaction` with `CanRun` and `CanWait` | The API asks its questions here: the same amount today, a page that may still be paid. Nothing is charged yet. What it refuses stands in the panel, and the payment stays as it is |
| Its payment type | `ProgramProperties`, by company and clinic (`companyType.ts`) | That of the card company's setup, a clinic's own first, else the first type (`FormPayment`, `GetPayTypeOfSetup`); the one on the page where the practice wants it chosen (`PaymentsPromptForPayType`). **Pay into Account** goes along when the page has the same type; else the API takes the first account of the charge's type |
| Run | `runCardTransaction` | It is sent to the card company once. If its answer is lost, the page looks at what is on record. Only if that is still `Prepared`, or the company's page is open and its address didn't arrive, it is run again, by the same number: the API sends it once at most. What is refused to that second try alone, as when the sign-in has ended, ends nothing |
| Wait | `getCardTransaction` with `Watching`, every 2 seconds | It keeps nobody signed in |
| Stop waiting | `leaveCardTransaction` | It stops nothing at the card company, so one says what becomes of a late approval: enter it, or void it. A page of the card company that was opened, in whatever way, counts as one that can still be paid (`InBrowser`) |
| The end | | Approved, for less, declined, not charged, or not known. Then the page says not to charge it again, and leads to [Card Transactions](card-transactions.md) |
| Signature | `signCardTransaction` | PayConnect only. Nobody has to sign |

While a card is charged the payment can be neither saved nor deleted. A page that is closed meanwhile needs nothing: the server then enters a late approval and raises an alert.

**When nobody waits any more and the end isn't known,** the payment says so, and **Look again** asks for the end (`OpenCard.tsx`). Until it is known the payment can be neither saved nor deleted, as an approval that still comes is entered by the
server. Until it is settled no card is charged again from here, whatever the amount. Where a person has to settle it, the payment can be entered by hand meanwhile.

**Return** and **Void** are under **...** of a payment by card. They go by the charge that the payment has; a payment from before there were card transactions goes by its number. PaySimple gives back the whole payment.

## CareCredit

Where the program link is on. The server talks to CareCredit and gives the address of its page, which holds a session: it opens at once in a tab of its own and is written nowhere. A panel here waits; **Get the
result**, or closing it, asks what came of it, and the page says it, also when its form is gone. Of a purchase or a refund that isn't finished, failed, or of which no answer came, the message stands until somebody closes it: a purchase that the patient finishes later comes on the account by itself, and nobody enters it by hand (`FormPayment.CardRouted`, `RunCareCreditRouted`). Seen with made-up answers only, never with CareCredit itself.

| What | To know |
|---|---|
| **Get CareCredit Self-Service Link**, in Account under Payment | The amount begins with Pat Est Bal (`ControlAccount:1372`). By the patient's provider and clinic. Where providers have merchant numbers and this one has none that can be used, one chooses another who has (`CareCreditL.TryGetNewProvOrRegisterProv`) |
| **CareCredit**, the button that the practice has put on Account's toolbar | `FormCareCredit`: the offer where the patient is pre-approved, else the application; Lookup; Reports; Promotions with `Setup`; Transactions. Where providers have merchant numbers of their own, only those are offered, and a closed one opens nothing. It begins with the clinic one works in |
| **CareCredit** in a new payment | CareCredit gets the payment as it stands, with its amount. Nothing is saved here: the server writes the payment when CareCredit has the purchase, also days later, so the form ends either way and nobody enters it by hand (`FormPayment:455`). Its type is that of CareCredit's setup, unless the practice wants it chosen (`PaymentsPromptForPayType`). Without one in the setup for the clinic nothing opens. An account chosen for another type stays behind. Where providers have merchant numbers of their own it goes by the provider of the splits; with several one is asked, the patient's first (`FormPayment:1123`), and where nobody works at the clinic the page says "No providers found." |
| **...** > **Return** in a payment that was made with CareCredit | CareCredit's refund page, for that purchase (`FormPayment:765`). Needs `PaymentCreate` for today. A purchase can't be voided |
| Staff who may not send applications for patients, as in California | Apply can't be pressed there, and says why. The Windows app doesn't show the button |

**A payment is charged once,** by two checks of the page. While CareCredit's page is open for a payment nothing of it can be changed, saved or charged to a card, and while the panel Card is open CareCredit can't be opened. Where the practice has CareCredit, or had it, a charge
also asks first what was begun for this patient on another page or computer and may still go through (`listCardTransactions`, `listOpenCardApprovals`; `openCharges.ts`): then a person says whether the patient pays both. If that can't be read,
nothing is charged.

## Not built

| What | Until |
|---|---|
| X-Charge, and the terminal of Global Payments V1 | Their program runs on one computer: the Windows app |
| Auth, and completing one (Force); a return or void of a charge that isn't here | Windows app |
| Saving a card on PayConnect's page without charging it | Windows app: only its own window gets the answer of that page. With a charge the card is saved |
| A bank account or a card whose number staff type for PaySimple | Windows app |
| Print Receipt | The receipt is on the payment. Printing it comes with the other receipts |
| Recurring Charge History of one patient | The API lists it for the practice only: [CC Recurring](recurring-cards.md), where the page leads |

## Different from the Windows app

| What | Windows app | Here | Why |
|---|---|---|---|
| Card number | Can be typed; only the last four digits are saved | Four digits | No card number in the page |
| Next Charge Date | From the start date | From today, once the start is over | It answers when it is charged next |
| Saving the payment | After the approval the payment window is saved | It is saved with the approval | The server writes it |
