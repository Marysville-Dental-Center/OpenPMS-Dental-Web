// SPDX-License-Identifier: AGPL-3.0-or-later
// Allocations Setup, Default Procedures and Electronic Billing (FormAllocationsSetup.cs, FormDefaultCCProcs.cs, FormEbillSetup.cs), as pages
// of settings like those of Preferences.
import { choice, def, onOff, type Page, type Row, type See, words } from "../preferences/rows";

/** Yes, No, or never said: as the program stores it. Never said is no. */
const yesNo = { on: "1", off: "2" } as const;

export const allocationsPage: Page = {
  id: "allocations",
  name: "Allocations",
  title: "Allocations Setup",
  groups: [
    {
      title: "Paysplits",
      rows: [
        choice(
          "RigorousAccounting",
          "How payments are split",
          [
            ["0", "Rigorous: payments are automatically split by procedure, and the provider is enforced"],
            ["1", "Auto-Split: highlight procedures before entering a payment, and it is split to those"],
            ["2", "Manual: usually no splits, so this looks simpler"],
          ],
          { isOpen: true },
        ),
        onOff("PaymentWindowDefaultHideSplits", "Hide paysplits from Payment window by default", {
          hint: "Not recommended. It's good to see the splits even if you don't change them",
        }),
      ],
    },
    {
      title: "Adjustments",
      rows: [
        choice(
          "RigorousAdjustments",
          "How adjustments are linked",
          [
            ["0", "Rigorous: adjustments are automatically linked to procedures, and that is enforced"],
            ["1", "Link Only: links are made automatically, but can be edited"],
            ["2", "Manual: for not paying providers by collections"],
          ],
          { isOpen: true },
        ),
        onOff("AdjustmentsOffsetEachOther", "+/- Adjustments offset each other"),
      ],
    },
    {
      title: "Treatment Planned Prepayments",
      rows: [
        onOff("PrePayAllowedForTpProcs", "Allow prepayments to allocate to treatment planned procedures", {
          ...yesNo,
          also: (isOn): Readonly<Record<string, string>> => (isOn ? {} : { TpPrePayIsNonRefundable: "0" }),
        }),
        onOff("TpPrePayIsNonRefundable", "TP prepayments are non-refundable", {
          isShown: ({ now }) => now("PrePayAllowedForTpProcs") === "1",
        }),
        def("TpUnearnedType", "Default treatment planned procedure unearned type", "PaySplitUnearnedType"),
      ],
    },
    {
      title: "Unearned Income",
      rows: [
        def("PrepaymentUnearnedType", "Default unearned type for unallocated paysplits", "PaySplitUnearnedType"),
        onOff("AllowPrepayProvider", "Allow assigning unearned income to providers"),
        onOff("ShowAllocateUnearnedPaymentPrompt", "Prompt user to allocate unearned income after creating a claim"),
      ],
    },
    {
      title: "Income Transfers",
      rows: [
        onOff("ShowIncomeTransferManager", "Show Income Transfer Manager"),
        onOff("ClaimPayByTotalSplitsAuto", "Claim Pay by Total splits automatically"),
        choice("IncomeTransfersMadeUponClaimReceived", "Make claim specific income transfers when received", [
          ["1", "When necessary"],
          ["2", "Never"],
          ["0", "Only if Paysplits is Rigorous"],
        ]),
        onOff(
          "IncomeTransfersTreatNegativeProductionAsIncome",
          "Income transfers treat negative production as income",
          {
            hint: "Applies to the Income Transfer Manager. Not recommended for offices that pay providers based on collections",
          },
        ),
        onOff("IncomeTransfersLimitToPatPayments", "Limit manual income transfers to the amount of patient payments", {
          hint: "Insurance income and adjustments cannot be moved into patient credit then. The automatic transfer tools are not affected",
        }),
        onOff("ProviderIncomeTransferShows", "Show provider income transfer window after entering insurance payment"),
      ],
    },
  ],
};

const alike = {
  PrePayAllowedForTpProcs: "2",
  TpPrePayIsNonRefundable: "0",
  PaymentWindowDefaultHideSplits: "0",
  ClaimPayByTotalSplitsAuto: "1",
  AdjustmentsOffsetEachOther: "1",
};
/** What the three buttons of the window set at once. Unearned Income stays as it is. */
export const allAtOnce: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "Rigorous Line Item": { ...alike, RigorousAccounting: "0", RigorousAdjustments: "0", ShowIncomeTransferManager: "1" },
  Default: { ...alike, RigorousAccounting: "1", RigorousAdjustments: "1", ShowIncomeTransferManager: "1" },
  Simple: { ...alike, RigorousAccounting: "2", RigorousAdjustments: "2", ShowIncomeTransferManager: "0" },
};

export const cardProceduresPage: Page = {
  id: "default-cc-procedures",
  name: "Default CC Procedures",
  title: "Default Procedures",
  groups: [
    {
      title: "Recurring charges",
      rows: [
        {
          kind: "codes",
          name: "DefaultCCProcs",
          text: "Procedures",
          hint: "They will be authorized for recurring charges when a new credit card is added",
        },
      ],
    },
  ],
};

/** The way of sending, by its number. */
const method = { none: "0", dentalXChange: "1", file: "2", claimX: "3", eds: "4" } as const;
const isBy =
  (...some: readonly string[]) =>
  ({ now }: See) =>
    some.includes(now("BillingUseElectronic") || method.none);
const usualUrl = "https://claimconnect.dentalxchange.com/dci/upload.svl";
const onlyFor = "Only with DentalXChange";

/** Each way has its own folder. */
const folder = (name: string, way: string): Row =>
  words(name, "Output Path", {
    isLong: true,
    lines: 1,
    isShown: isBy(way),
    hint: "A folder as the computer that sends the statements sees it",
    fault: (value) => (value.trim() ? null : "Please choose a valid Output Path."),
  });

export const electronicBillingPage: Page = {
  id: "electronic-billing",
  name: "Electronic Billing",
  title: "Electronic Billing",
  groups: [
    {
      title: "Who sends the statements on paper",
      rows: [
        choice("BillingUseElectronic", "Sent by", [
          "No electronic billing",
          "DentalXChange",
          "Output to file",
          "ClaimX / ExtraDent",
          "EDS",
        ]),
        words("BillingElectStmtUploadURL", "URL Override", {
          isLong: true,
          lines: 1,
          isShown: isBy(method.dentalXChange),
          hint: "The address that the statements go to",
          fault: (value) => (value.trim() ? null : `It can't be blank. The usual one is ${usualUrl}`),
        }),
        folder("BillingElectStmtOutputPathPos", method.file),
        folder("BillingElectStmtOutputPathClaimX", method.claimX),
        folder("BillingElectStmtOutputPathEds", method.eds),
        words("BillingElectVendorId", "Vendor ID", {
          why: (see) => (isBy(method.dentalXChange)(see) ? undefined : onlyFor),
        }),
        words("BillingElectVendorPMSCode", "Vendor PMS Code", {
          why: (see) => (isBy(method.dentalXChange)(see) ? undefined : onlyFor),
        }),
      ],
    },
    {
      title: "On the statement",
      rows: [
        {
          kind: "marks",
          name: "BillingElectCreditCardChoices",
          text: "Credit Card Choices",
          choices: [
            ["MC", "Master Card"],
            ["V", "Visa"],
            ["D", "Discover"],
            ["A", "American Express"],
          ],
        },
        onOff("BillingElectIncludeAdjustDescript", "Include 'Adjust' in the description for adjustments"),
        onOff("BillingElectCreatePDF", "Generate PDF", {
          why: (see) =>
            isBy(method.dentalXChange, method.claimX)(see)
              ? undefined
              : "Only with DentalXChange and ClaimX / ExtraDent",
        }),
        onOff("BillingElectIncludeClinicNums", "Include Clinic Number", {
          isShown: (see) => see.hasClinics && isBy(method.file)(see),
        }),
      ],
    },
  ],
};

export const usesSignIn = isBy(method.dentalXChange);

export const accountPages: readonly { page: Page; address: string }[] = [
  allocationsPage,
  cardProceduresPage,
  electronicBillingPage,
].map((page) => ({ page, address: `/setup/account/${page.id}` }));
