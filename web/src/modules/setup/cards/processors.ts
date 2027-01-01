// SPDX-License-Identifier: AGPL-3.0-or-later
// The card processors whose settings a practice may have, as tables of their settings (FormXchargeSetup.cs, FormPayConnectSetup.cs,
// FormPaySimpleSetup.cs, FormEdgeExpressSetup.cs, FormGlobalPaymentsV2Setup.cs, FormCareCreditSetup.cs). The names of the settings are
// those of the database.
import type { Schemas } from "../../../api/types";

export type Whole = Schemas["ProgramWhole"];
type Setting = NonNullable<Whole["Properties"]>[number];

interface Common {
  /** As the database names it. */
  name: string;
  text: string;
  hint?: string;
  /** One for all clinics: changed by those who see all clinics, but for what `isForAnybody` says. */
  isOfPractice?: boolean;
  isForAnybody?: boolean;
  /** Changed only with the permission for keys, though it is none. */
  isLikeKey?: boolean;
  /** Without clinics it isn't there. */
  isWithClinics?: boolean;
  /** What is to be known about what stands there. */
  noteOf?: (value: string) => string | undefined;
  /** With these a clinic is its own customer of the processor. */
  isOfAccount?: boolean;
  /** What is wrong with it. Blank is looked at by `faultOf`. */
  pattern?: readonly [RegExp, string];
}
export type Field =
  | (Common & { kind: "text"; letters?: number })
  /** Never shown, only typed anew. */
  | (Common & { kind: "secret" })
  | (Common & { kind: "switch"; isOnWithout?: boolean })
  /** Without a value the first one counts; with `mustBeChosen` none does. */
  | (Common & { kind: "choice"; choices: readonly (readonly [value: string, text: string])[]; mustBeChosen?: boolean })
  /** A definition of the payment types. */
  | (Common & { kind: "payType" })
  | (Common & { kind: "patField"; type: Schemas["PatFieldType"] });

/** Reads a setting as it stands on the page, for the clinic that is looked at. A secret is "set" or blank. */
export type Now = (name: string) => string;

export interface Processor {
  /** As the program has it. */
  id: string;
  title: string;
  about: string;
  fields: readonly Field[];
  /** Its switch for payments on the web; only one processor may have it on for a clinic. */
  online?: string;
  /** Its terminals are kept under this word. */
  terminals?: string;
  /** They can be asked from the processor. */
  canImport?: boolean;
  canTest?: boolean;
  sandbox?: string;
  /** What the server calls the credentials when they are tested as typed. */
  tested?: Readonly<Record<string, string>>;
  /** Written to all clinics that are seen whenever something is saved, where the setting is there with another value. */
  written?: readonly [name: string, value: string];
  /** What has to be there when it is on. `hasClinics`: each clinic may be without. */
  faultOf: (now: Now, hasClinics: boolean) => string | null;
}

const receipts = (name: string): Field => ({ kind: "switch", name, text: "Print receipts by default" });
const noSaving = (name: string): Field => ({ kind: "switch", name, text: "Prevent saving new cards" });
const duplicates = (name: string): Field => ({
  kind: "switch",
  name,
  text: "Recurring charges force duplicates by default",
});
const signature = (name: string): Field => ({
  kind: "switch",
  name,
  text: "Prompt for signature on CC trans by default",
});
const payType = (name: string, text = "Payment Type"): Field => ({ kind: "payType", name, text });
const xWeb = (web: string, key: string, terminal: string): readonly Field[] => [
  {
    kind: "text",
    name: web,
    text: "X-Web ID",
    letters: 14,
    isOfAccount: true,
    pattern: [/^\d{12}$/, "XWeb ID must be 12 digits."],
  },
  {
    kind: "secret",
    name: key,
    text: "Auth Key",
    isOfAccount: true,
    pattern: [/^[A-Za-z0-9]{32}$/, "Auth Key must be 32 alphanumeric characters."],
  },
  {
    kind: "text",
    name: terminal,
    text: "Terminal ID",
    letters: 10,
    isOfAccount: true,
    pattern: [/^\d{8}$/, "Terminal ID must be 8 digits."],
  },
];
/** All three or none. */
const xWebFault = (now: Now, web: string, key: string, terminal: string, type: string): string | null => {
  const has = [web, key, terminal].map((name) => now(name) !== "");
  if (!has.includes(true)) return null;
  if (!has[0]) return "XWeb ID must be 12 digits.";
  if (!has[1]) return "Auth Key must be 32 alphanumeric characters.";
  if (!has[2]) return "Terminal ID must be 8 digits.";
  return isNone(now(type)) ? "Please select a payment type first." : null;
};
const daysAhead = ["2", "3", "4"];
const isNone = (value: string): boolean => value === "" || value === "0";

export const processors: readonly Processor[] = [
  {
    id: "MeetInTheCloud",
    title: "Global Payments V2",
    about:
      "Card terminals and saved cards, with the practice's own app. A clinic without its own App ID uses the practice's.",
    terminals: "MeetInTheCloud",
    canTest: true,
    sandbox: "GlobalPaymentsV2UseSandbox",
    tested: { GlobalPaymentsV2AppId: "AppId", GlobalPaymentsV2AppKey: "AppKey" },
    fields: [
      { kind: "text", name: "GlobalPaymentsV2AppId", text: "App ID", isOfAccount: true },
      { kind: "secret", name: "GlobalPaymentsV2AppKey", text: "App Key", isOfAccount: true },
      { kind: "text", name: "GlobalPaymentsV2AccountName", text: "Account name", isOfAccount: true },
      payType("PaymentType"),
      receipts("GlobalPaymentsV2PrintReceipt"),
      noSaving("GlobalPaymentsV2PreventSavingNewCC"),
      duplicates("GlobalPaymentsV2ForceRecurringCharge"),
      {
        kind: "switch",
        name: "GlobalPaymentsV2UseSandbox",
        text: "Use the sandbox",
        hint: "Test mode, nothing is charged; for all clinics",
        isOfPractice: true,
      },
    ],
    faultOf: (now, hasClinics) => {
      const [id, key] = [now("GlobalPaymentsV2AppId"), now("GlobalPaymentsV2AppKey")];
      if (!id && !key) return hasClinics ? null : "Enter the App ID and App Key before enabling.";
      if (!id) return "Enter the App ID.";
      if (!key) return "Enter the App Key.";
      return isNone(now("PaymentType")) ? "Select the payment type." : null;
    },
  },
  {
    id: "EdgeExpress",
    title: "Global Payments V1",
    about: "To enable it for a clinic, enter the X-Web credentials for that clinic.",
    online: "EdgeExpressIsOnlinePaymentsEnabled",
    fields: [
      ...xWeb("EdgeExpressXWebID", "EdgeExpressAuthKey", "EdgeExpressTerminalID"),
      payType("EdgeExpressPaymentType"),
      signature("EdgeExpressPromptSignature"),
      receipts("EdgeExpressPrintReceipt"),
      noSaving("EdgeExpressPreventSavingNewCC"),
      duplicates("EdgeExpressForceRecurringCharge"),
      {
        kind: "switch",
        name: "EdgeExpressIsOnlinePaymentsEnabled",
        text: "Enable payments for Payment Portal and eClipboard",
      },
      {
        kind: "choice",
        name: "EdgeExpressReturnMode",
        text: "Return mode",
        hint: "How the Windows app notices that the card page is done",
        choices: [
          ["Embedded", "In the program (default)"],
          ["Loopback", "Local listener on the computer (127.0.0.1)"],
        ],
      },
      {
        kind: "text",
        name: "EdgeExpressReturnUrl",
        text: "Return URL",
        hint: "Blank uses the built-in address",
        letters: 28,
        pattern: [
          /^(https:\/\/[^\s/#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)(\/[^\s#]*)?$/i,
          "The return URL must be a full https address, without “#”.",
        ],
      },
      {
        kind: "switch",
        name: "EdgeExpressUseTestGateway",
        text: "Use the card processor's test gateway",
        hint: "For all clinics",
        isOfPractice: true,
      },
    ],
    faultOf: (now) =>
      xWebFault(now, "EdgeExpressXWebID", "EdgeExpressAuthKey", "EdgeExpressTerminalID", "EdgeExpressPaymentType"),
  },
  {
    id: "PayConnect",
    title: "PayConnect",
    about: "The API key and the sandbox apply to every clinic. Each clinic has its own Secret.",
    online: "IsOnlinePaymentsEnabled",
    terminals: "PayConnect",
    canImport: true,
    canTest: true,
    sandbox: "PayConnect2 Use Sandbox",
    tested: { "API Key": "ApiKey", "API Secret": "Secret" },
    // Its first version is gone: a clinic that still has it couldn't take payments.
    written: ["Program Version", "2"],
    fields: [
      { kind: "secret", name: "API Key", text: "API key", isOfPractice: true },
      { kind: "secret", name: "API Secret", text: "Secret", isOfAccount: true },
      payType("PaymentType"),
      {
        kind: "choice",
        name: "DefaultProcessingMethod",
        text: "Default Processing Method",
        mustBeChosen: true,
        choices: [
          ["0", "Web Service"],
          ["1", "Terminal"],
        ],
      },
      { kind: "switch", name: "TerminalProcessingEnabled", text: "Enable terminal processing" },
      {
        kind: "switch",
        name: "PayConnect2.0 Integration Type: 0 for normal, 1 for surcharge",
        text: "Surcharge account",
      },
      noSaving("PayConnectPreventSavingNewCC"),
      { kind: "switch", name: "IsOnlinePaymentsEnabled", text: "Payment Portal Payments" },
      {
        kind: "switch",
        name: "PayConnect2 Use Sandbox",
        text: "Use sandbox",
        hint: "Transactions are tests and nothing is charged; for all clinics",
        isOfPractice: true,
        isLikeKey: true,
      },
    ],
    faultOf: (now, hasClinics) => {
      if (!now("API Key")) return "Please enter the API key first.";
      if (!now("API Secret") && !hasClinics) return "Please enter a Secret first.";
      if (!now("API Secret") && now("TerminalProcessingEnabled") !== "1") return null;
      if (!["0", "1"].includes(now("DefaultProcessingMethod")))
        return "Please select a default processing method type first.";
      return isNone(now("PaymentType")) ? "Please select a payment type first." : null;
    },
  },
  {
    id: "PaySimple",
    title: "PaySimple",
    about: "To enable it for a clinic, set the Username and Key for that clinic.",
    online: "PaySimpleIsOnlinePaymentsEnabled",
    canTest: true,
    tested: { "PaySimple API User Name": "ApiUserName", "PaySimple API Key": "ApiKey" },
    fields: [
      { kind: "text", name: "PaySimple API User Name", text: "Username", isOfAccount: true },
      { kind: "secret", name: "PaySimple API Key", text: "Key", isOfAccount: true },
      {
        kind: "choice",
        name: "PaySimple Environment",
        text: "Environment",
        choices: [
          ["Production", "Production"],
          ["Sandbox", "Sandbox"],
        ],
      },
      payType("PaySimple Payment Type CC", "Payment Type Credit Card"),
      payType("PaySimple Payment Type ACH", "Payment Type ACH"),
      receipts("PaySimplePrintReceipt"),
      noSaving("PaySimplePreventSavingNewCC"),
      {
        kind: "switch",
        name: "PaySimpleAchStatusCheck",
        text: "Check ACH payment statuses every hour",
        hint: "For all clinics",
        isOfPractice: true,
        isForAnybody: true,
        isOnWithout: true,
      },
    ],
    faultOf: (now, hasClinics) => {
      const has = [now("PaySimple API User Name"), now("PaySimple API Key")].map((value) => value !== "");
      if (!has.includes(true) && hasClinics) return null;
      if (has.includes(false)) return "Please enter a username and key first.";
      return isNone(now("PaySimple Payment Type CC")) || isNone(now("PaySimple Payment Type ACH"))
        ? "Please select the payment types first."
        : null;
    },
  },
  {
    id: "Xcharge",
    title: "X-Charge",
    about:
      "At the desk it needs its own program on a Windows computer. To enable it for a clinic, set its Username and Password.",
    online: "IsOnlinePaymentsEnabled",
    fields: [
      { kind: "text", name: "Username", text: "Username", isOfAccount: true },
      { kind: "secret", name: "Password", text: "Password", isOfAccount: true },
      payType("PaymentType"),
      signature("PromptSignature"),
      receipts("PrintReceipt"),
      noSaving("XChargePreventSavingNewCC"),
      duplicates("XChargeForceRecurringCharge"),
      ...xWeb("XWebID", "AuthKey", "TerminalID"),
      { kind: "switch", name: "IsOnlinePaymentsEnabled", text: "Enable X-Web for Payment Portal payments" },
    ],
    faultOf: (now, hasClinics) => {
      const has = [now("Username"), now("Password")].map((value) => value !== "");
      if (has.includes(false) && !hasClinics) return "Please enter a username and password first.";
      const isUsed = !has.includes(false);
      if (isUsed && isNone(now("PaymentType"))) return "Please select a payment type first.";
      return xWebFault(now, "XWebID", "AuthKey", "TerminalID", "PaymentType");
    },
  },
  {
    id: "CareCredit",
    title: "CareCredit",
    about:
      "Financing for patients. Its connection and the times of its batch are in Setup > Program Links > CareCredit.",
    fields: [
      {
        kind: "text",
        name: "CareCreditMerchantNumber",
        text: "Merchant Number",
        letters: 18,
        // One with an "x" before it has been closed.
        pattern: [/^x?\d{16}$/i, "Merchant Number must be a valid 16-digit number."],
        noteOf: (value) => (/^x/i.test(value) ? "This merchant number has been closed. Enter a new one." : undefined),
      },
      {
        kind: "switch",
        name: "CareCreditIsMerchantNumberByProv",
        text: "Merchant number by provider",
        isOfPractice: true,
        isForAnybody: true,
        isWithClinics: true,
      },
      payType("CareCreditPaymentType"),
      {
        kind: "choice",
        name: "QSBatchEnabled",
        text: "Quickscreen Feature",
        choices: [
          ["0", "Off"],
          ["1", "On (with Bal)"],
          ["2", "On (no Bal)"],
          ["3", "Lookup Only"],
        ],
      },
      {
        kind: "choice",
        name: "CareCreditQSBatchDays",
        text: "Days ahead to check for pre-approvals",
        mustBeChosen: true,
        choices: daysAhead.map((one) => [one, one] as const),
      },
      {
        kind: "patField",
        type: "CareCreditStatus",
        name: "CareCreditPatField",
        text: "Pre-Approval Status Patient Field",
        isOfPractice: true,
        isForAnybody: true,
      },
      {
        kind: "patField",
        type: "CareCreditPreApprovalAmt",
        name: "CareCreditPatFieldPreApprovalAmt",
        text: "Pre-Approval Amount Patient Field",
        isOfPractice: true,
        isForAnybody: true,
      },
      {
        kind: "patField",
        type: "CareCreditAvailableCredit",
        name: "CareCreditPatFieldAvailableCredit",
        text: "Available Credit Patient Field",
        isOfPractice: true,
        isForAnybody: true,
      },
    ],
    faultOf: (now, hasClinics) => {
      const number = now("CareCreditMerchantNumber");
      const isByProvider = hasClinics && now("CareCreditIsMerchantNumberByProv") === "1";
      if (!number && !isByProvider && !hasClinics) return "Merchant Number must be a valid 16-digit number.";
      if (!number && !isByProvider) return null;
      if (isNone(now("CareCreditPaymentType"))) return "Please select a payment type first.";
      if (!isNone(now("QSBatchEnabled")) && !daysAhead.includes(now("CareCreditQSBatchDays")))
        return "Number of days out Batch Quickscreen Setting required.";
      return isNone(now("CareCreditPatField")) ? "Approval Status Patient Field is required." : null;
    },
  },
];

/** Only one of these can be on. */
const exclusive = ["Xcharge", "EdgeExpress", "MeetInTheCloud"];
export function conflictOf(id: string, enabled: readonly string[]): string | null {
  const others = exclusive.includes(id) ? exclusive.filter((one) => one !== id && enabled.includes(one)) : [];
  if (others.length === 0) return null;
  const names = others.map((one) => processors.find((of) => of.id === one)?.title ?? one);
  return `Only one of X-Charge, Global Payments V1 and Global Payments V2 can be enabled at a time. Turn off ${names.join(", ")} first.`;
}

/** What was typed, by clinic and setting. */
export type Draft = Readonly<Record<string, string>>;
export const keyOf = (field: Pick<Field, "name" | "isOfPractice">, clinic: number): string =>
  `${field.isOfPractice ? 0 : clinic}|${field.name}`;

const rowOf = (whole: Whole, name: string, clinic: number): Setting | undefined =>
  whole.Properties?.find(({ PropertyDesc, ClinicNum }) => PropertyDesc === name && ClinicNum === clinic);

/** That of the clinic, else of the practice. Of a secret only whether there is one. */
export function storedOf(whole: Whole, field: Pick<Field, "name" | "kind" | "isOfPractice">, clinic: number): string {
  const row = (field.isOfPractice ? undefined : rowOf(whole, field.name, clinic)) ?? rowOf(whole, field.name, 0);
  if (field.kind === "secret") return row?.IsSet ? "set" : "";
  return row?.Value ?? "";
}
export const nowOf =
  (whole: Whole, processor: Processor, draft: Draft, clinic: number): Now =>
  (name) => {
    const field = processor.fields.find((one) => one.name === name);
    if (!field) return "";
    const typed = draft[keyOf(field, clinic)];
    if (typed !== undefined) return field.kind === "secret" ? (typed.trim() ? "set" : "") : typed.trim();
    return storedOf(whole, field, clinic);
  };

/** Clinics whose account is the practice's: they get what is changed there. */
export function followersOf(whole: Whole, processor: Processor): readonly number[] {
  const account = processor.fields.filter(({ isOfAccount }) => isOfAccount);
  const clinics = new Set((whole.Properties ?? []).map(({ ClinicNum }) => ClinicNum).filter((one) => one > 0));
  return [...clinics].filter(
    (clinic) =>
      account.length > 0 &&
      account.every(({ name, kind }) => {
        const own = rowOf(whole, name, clinic);
        if (!own) return true;
        return kind === "secret" ? own.IsSameAsPractice === true : own.Value === (rowOf(whole, name, 0)?.Value ?? "");
      }),
  );
}

interface Save {
  PropertyDesc: string;
  ClinicNum: number;
  Value: string;
}
/** What is sent: only what was changed, and for the clinics that follow the practice the same. */
export function changesOf(
  whole: Whole,
  processor: Processor,
  draft: Draft,
): { Properties: readonly Save[]; Secrets: readonly Save[] } {
  const Properties: Save[] = [];
  const Secrets: Save[] = [];
  const followers = followersOf(whole, processor);
  for (const [key, typed] of Object.entries(draft)) {
    const [number = "0", ...rest] = key.split("|");
    const clinic = Number(number);
    const field = processor.fields.find(({ name }) => name === rest.join("|"));
    if (!field) continue;
    const Value = typed.trim();
    if (field.kind !== "secret" && Value === storedOf(whole, field, clinic)) continue;
    const list = field.kind === "secret" ? Secrets : Properties;
    list.push({ PropertyDesc: field.name, ClinicNum: clinic, Value });
    if (clinic !== 0 || field.isOfPractice) continue;
    for (const one of followers) {
      const own = rowOf(whole, field.name, one);
      const isLike =
        field.isOfAccount || (field.kind === "payType" && own?.Value === rowOf(whole, field.name, 0)?.Value);
      if (own && isLike && draft[keyOf(field, one)] === undefined)
        list.push({ PropertyDesc: field.name, ClinicNum: one, Value });
    }
  }
  return { Properties, Secrets };
}

/** `written`, for these clinics. */
export const writtenTo = (whole: Whole, { written }: Processor, clinics: readonly number[]): readonly Save[] =>
  (whole.Properties ?? []).flatMap(({ PropertyDesc, ClinicNum, Value }) =>
    written && PropertyDesc === written[0] && Value !== written[1] && clinics.includes(ClinicNum)
      ? [{ PropertyDesc, ClinicNum, Value: written[1] }]
      : [],
  );

/** The first thing that is wrong, of the clinics that somebody looked at. */
export function faultIn(
  whole: Whole,
  processor: Processor,
  draft: Draft,
  isOn: boolean,
  clinics: readonly { clinic: number; name: string }[],
): string | null {
  for (const { clinic, name } of clinics) {
    const now = nowOf(whole, processor, draft, clinic);
    const typed = processor.fields.flatMap((field) => {
      const value = draft[keyOf(field, clinic)]?.trim();
      return value && field.pattern && !field.pattern[0].test(value) ? [field.pattern[1]] : [];
    });
    const fault = typed[0] ?? (isOn ? processor.faultOf(now, clinics.length > 1) : null);
    if (fault) return clinics.length > 1 ? `${name}: ${fault}` : fault;
  }
  return null;
}
