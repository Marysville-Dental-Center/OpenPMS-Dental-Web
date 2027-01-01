// SPDX-License-Identifier: AGPL-3.0-or-later
// Clearinghouses and their payers (FormClearinghouseEdit.cs, OpenPmsApiClearinghouse.cs, FormClearinghousePayerEdit.cs): what each needs, and
// what of it goes to the server.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

type Whole = Schemas["ClearinghouseEdit"];
type ClinicRow = Whole["Clinics"][number];
export type Format = Schemas["ElectronicClaimFormat"];
export type Bridge = Schemas["ClearinghouseBridge"];
export type Saving = Schemas["ClearinghouseSave"];

export const formats: readonly Format[] = [
  "None",
  "Renaissance",
  "Canadian",
  "Dutch",
  "x837D_5010_dental",
  "x837_5010_med_inst",
  "Ramq",
];
/** Stored from long ago. It is shown, and another one has to be chosen. */
export const isOldFormat = (format: Format): boolean => format === "x837D_4010";
export const bridges: readonly Bridge[] = [
  "OpenPmsApi",
  "None",
  "WebMD",
  "BCBSGA",
  "Renaissance",
  "ClaimConnect",
  "RECS",
  "Inmediata",
  "AOS",
  "PostnTrack",
  "ITRANS",
  "Tesia",
  "MercuryDE",
  "ClaimX",
  "DentiCal",
  "EmdeonMedical",
  "Claimstream",
  "NHS",
  "EDS",
  "Ramq",
  "EdsMedical",
  "Lantek",
  "ITRANS2",
  "VyneDental",
];
/** Those that bring payments and take claims into a folder. */
export const hasServices = (bridge: Bridge): boolean =>
  ["ClaimConnect", "EDS", "Claimstream", "ITRANS", "ITRANS2", "EmdeonMedical", "EdsMedical"].includes(bridge);
export const isCanadian = (bridge: Bridge): boolean => ["Claimstream", "ITRANS", "ITRANS2"].includes(bridge);
export const takesAttachments = (bridge: Bridge): boolean => bridge === "EDS" || bridge === "ClaimConnect";
export const isX12 = (format: Format): boolean => format.startsWith("x837");

/** What the server only says that it is there: nothing was typed, it is cleared (""), or a new one. */
export type Secret = string | null;

export interface Own {
  LoginID: string;
  ExportPath: string;
  ResponsePath: string;
  ClientProgram: string;
  SenderTIN: string;
  SenderName: string;
  SenderTelephone: string;
  IsClaimExportAllowed: boolean;
  IsEraDownloadAllowed: Schemas["EraBehaviors"];
  IsAttachmentSendAllowed: boolean;
  EnableXConnect: boolean;
  Password: Secret;
  LocationID: Secret;
}
type Word = (typeof words)[number];
/** What a clinic has of its own. `null`: the practice's word holds, also one that is typed after it. */
export type ClinicOwn = Omit<Own, Word> & Record<Word, string | null>;
export interface Draft extends Own {
  Description: string;
  Eformat: Format;
  CommBridge: Bridge;
  Payors: string;
  ISA02: Secret;
  ISA04: Secret;
  ISA05: string;
  ISA07: string;
  ISA08: string;
  ISA15: string;
  GS03: string;
  SeparatorData: string;
  ISA16: string;
  SeparatorSegment: string;
  ModemPort: string;
  /** Those of clinics that have values of their own, or got some here. */
  clinics: Readonly<Record<string, ClinicOwn>>;
}

const words = [
  "LoginID",
  "ExportPath",
  "ResponsePath",
  "ClientProgram",
  "SenderTIN",
  "SenderName",
  "SenderTelephone",
] as const;

const ownOf = (row: Partial<ClinicRow & Whole>): Own => ({
  ...(Object.fromEntries(words.map((name) => [name, row[name] ?? ""])) as Pick<Own, (typeof words)[number]>),
  IsClaimExportAllowed: row.IsClaimExportAllowed ?? true,
  IsEraDownloadAllowed: row.IsEraDownloadAllowed ?? "DownloadAndReceive",
  IsAttachmentSendAllowed: row.IsAttachmentSendAllowed ?? false,
  EnableXConnect: row.EnableXConnect ?? false,
  Password: null,
  LocationID: null,
});

/** A clinic's blank word is the practice's. */
const ofClinic = (row: ClinicRow): ClinicOwn => ({
  ...ownOf(row),
  ...(Object.fromEntries(words.map((name) => [name, row[name] || null])) as Record<Word, string | null>),
});

export function draftOf(row: Partial<Whole>): Draft {
  const practice = ownOf(row);
  return {
    ...practice,
    Description: row.Description ?? "",
    Eformat: row.Eformat ?? "None",
    CommBridge: row.CommBridge ?? "None",
    Payors: row.Payors ?? "",
    ISA02: null,
    ISA04: null,
    ISA05: row.ISA05 ?? "",
    ISA07: row.ISA07 ?? "",
    ISA08: row.ISA08 ?? "",
    ISA15: row.ISA15 ?? "",
    GS03: row.GS03 ?? "",
    SeparatorData: row.SeparatorData ?? "",
    ISA16: row.ISA16 ?? "",
    SeparatorSegment: row.SeparatorSegment ?? "",
    ModemPort: String(row.ModemPort ?? 0),
    // every clinic: those of this clearinghouse's rows.
    clinics: Object.fromEntries((row.Clinics ?? []).map((one) => [one.ClinicNum, ofClinic(one)])),
  };
}

/** A clinic as it is stored: one that has nothing of its own yet begins with the practice's switches. */
export const clinicRow = (draft: Draft, clinic: number): ClinicOwn =>
  draft.clinics[clinic] ?? {
    LoginID: null,
    ExportPath: null,
    ResponsePath: null,
    ClientProgram: null,
    SenderTIN: null,
    SenderName: null,
    SenderTelephone: null,
    IsClaimExportAllowed: draft.IsClaimExportAllowed,
    IsEraDownloadAllowed: draft.IsEraDownloadAllowed,
    IsAttachmentSendAllowed: draft.IsAttachmentSendAllowed,
    EnableXConnect: draft.EnableXConnect,
    Password: null,
    LocationID: null,
  };

/** What holds for a clinic: its own, and else the practice's as it stands now (Clearinghouses.OverrideFields). */
export const clinicOf = (draft: Draft, clinic: number): Own => {
  const own = clinicRow(draft, clinic);
  return {
    ...own,
    ...(Object.fromEntries(words.map((name) => [name, own[name] ?? draft[name]])) as Record<Word, string>),
  };
};

/** The connection to the API needs these values, whatever stood there before. */
export const withBridge = (draft: Draft, CommBridge: Bridge): Draft =>
  CommBridge === "OpenPmsApi"
    ? {
        ...draft,
        CommBridge,
        ISA05: draft.ISA05.trim() || "ZZ",
        ISA07: "ZZ",
        ISA08: "OPENPMSAPI",
        GS03: "OPENPMSAPI",
        ISA15: "P",
        Eformat: draft.Eformat === "x837_5010_med_inst" ? draft.Eformat : "x837D_5010_dental",
        // It signs in by itself, and has no folders and no program.
        LoginID: "",
        ExportPath: "",
        ResponsePath: "",
        ClientProgram: "",
        Password: "",
        LocationID: "",
        IsClaimExportAllowed: false,
      }
    : { ...draft, CommBridge };

const qualifiers = ["01", "14", "20", "27", "28", "29", "30", "33", "ZZ"];
const isHex = (text: string) => text === "" || /^[0-9A-F]{2}$/i.test(text);

function senderFault({ SenderTIN, SenderName, SenderTelephone }: Own, hasSender: boolean): string | null {
  if (!hasSender) return null;
  if (SenderTIN.length < 2) return "Sender TIN is required.";
  if (!SenderName) return "Sender Name is required.";
  return /^\d{10}$/.test(SenderTelephone) ? null : "Sender telephone must be 10 digits with no punctuation.";
}

const practiceOf = ({ clinics: _, ...practice }: Draft) => practice;

/**
 * `senders`: whether the sender stands there by itself, for the practice ("0") and for each clinic. What is the practice's is looked at for
 * a new one and when something of it was changed: who changes a clinic alone can't put it right.
 */
export function clearingFault(draft: Draft, senders: Readonly<Record<string, boolean>>, first?: Draft): string | null {
  const hasSender = senders["0"] ?? false;
  const isSender = hasSender === ((first?.SenderTIN ?? "") !== "");
  const isClinicsOnly = first !== undefined && isSender && isSame(practiceOf(draft), practiceOf(first));
  const fault = isClinicsOnly ? null : practiceFault(draft, hasSender);
  if (fault || !isX12(draft.Eformat)) return fault;
  return (
    Object.keys(draft.clinics)
      .map((clinic) => senderFault(clinicOf(draft, Number(clinic)), senders[clinic] ?? false))
      .find((one) => one !== null) ?? null
  );
}

function practiceFault(draft: Draft, hasSender: boolean): string | null {
  if (!draft.Description) return "Description cannot be blank.";
  if (!/^\d{1,3}$/.test(draft.ModemPort.trim()) || Number(draft.ModemPort) > 255)
    return "Modem Port is a small number.";
  if (isOldFormat(draft.Eformat))
    return "The format x837D_4010 is no longer supported: payers take 5010. Choose x837D_5010_dental for dental claims, or x837_5010_med_inst for medical ones, and save again.";
  if (draft.CommBridge === "OpenPmsApi" && !draft.Eformat.includes("5010"))
    return "The OpenPMS API takes 5010 claims only: choose the format x837D_5010_dental or x837_5010_med_inst.";
  if (!isX12(draft.Eformat)) return null;
  if (!draft.ISA05) return "ISA05 is required.";
  if (!qualifiers.includes(draft.ISA05)) return "ISA05 is not valid.";
  if (!draft.ISA07) return "ISA07 is required.";
  if (!qualifiers.includes(draft.ISA07)) return "ISA07 not valid.";
  if (draft.ISA08.length < 2) return "ISA08 not valid.";
  if (draft.ISA15 !== "T" && draft.ISA15 !== "P") return "ISA15 not valid.";
  if (draft.GS03.length < 2) return "GS03 is required.";
  if (!isHex(draft.SeparatorData)) return "Data element separator must be a valid 2 digit hexadecimal number or blank.";
  if (!isHex(draft.ISA16)) return "Component element separator must be a valid 2 digit hexadecimal number or blank.";
  if (!isHex(draft.SeparatorSegment)) return "Segment terminator must be a valid 2 digit hexadecimal number or blank.";
  return senderFault(draft, hasSender);
}

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/** What was changed. Without `key` it is a new one, and everything counts. A secret that nobody touched is left out, and so it stays. */
export function savingOf(draft: Draft, first: Draft, key: number | null): Saving {
  const { clinics, ModemPort, ...practice } = draft;
  const before = first as unknown as Record<string, unknown>;
  const changed = Object.fromEntries(
    Object.entries(practice).filter(
      ([name, value]) => value !== null && (key === null || !isSame(value, before[name])),
    ),
  );
  const Clinics = Object.entries(clinics)
    .filter(([clinic, own]) => !isSame(own, first.clinics[clinic]))
    .map(([clinic, own]) => ({
      ClinicNum: Number(clinic),
      ...Object.fromEntries(Object.entries(own).filter(([, value]) => value !== null)),
    }));
  return {
    ...changed,
    ...(key !== null && { ClearinghouseNum: key }),
    Description: draft.Description,
    Eformat: draft.Eformat,
    ...((key === null || ModemPort !== first.ModemPort) && { ModemPort: Number(ModemPort) }),
    ...(Clinics.length > 0 && { Clinics }),
  };
}

// ---- Payers -------------------------------------------------------------------------------------------------------------------------

export type Payer = Schemas["ClearinghousePayer"];
type Channel = Schemas["ClearinghouseChannel"];
const usualOrder: readonly Channel[] = ["Electronic", "Fax", "Mail"];

export const channelWords = ({ Channels }: Payer): readonly string[] =>
  Channels.map(({ Channel, State, StateDetail }) => `${Channel}: ${State}${StateDetail ? ` - ${StateDetail}` : ""}`);

/** The offered ones in the practice's order, and then those that it doesn't name. */
export const orderOf = ({ Channels, ChannelOrder }: Payer): readonly Channel[] => {
  const offered = Channels.map((one) => one.Channel);
  const wanted = (ChannelOrder?.length ? ChannelOrder : usualOrder).filter((one) => offered.includes(one));
  return [...wanted, ...offered.filter((one) => !wanted.includes(one))];
};

export interface PayerDraft {
  Name: string;
  ids: string;
  CarrierNums: readonly number[];
  fax: string;
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
  tax: string;
  order: readonly Channel[];
  isAutomatic: boolean;
  isMedicaid: boolean;
  Notes: string;
}

const taxShown = (stored: string | null | undefined): string => (stored ?? "").replace(/^(\d{2})(\d{7})$/, "$1-$2");
/** +15555550123 as 555-555-0123 */
const faxShown = (stored: string | null | undefined): string =>
  (stored ?? "").replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3");

export function payerDraft(payer: Payer | undefined, isMedicaid: boolean): PayerDraft {
  const hasCarriers = (payer?.CarrierNums ?? []).length > 0;
  const address = hasCarriers
    ? payer?.AddressInUse
    : payer?.Channels.find(({ Channel }) => Channel === "Mail")?.Address;
  return {
    Name: payer?.Name ?? "",
    ids: payer?.PayerIds.join(", ") ?? "",
    CarrierNums: payer?.CarrierNums ?? [],
    fax: faxShown(payer?.Channels.find(({ Channel }) => Channel === "Fax")?.FaxNumber),
    Address: address?.Address ?? "",
    Address2: address?.Address2 ?? "",
    City: address?.City ?? "",
    State: address?.State ?? "",
    Zip: address?.Zip ?? "",
    tax: taxShown(hasCarriers ? payer?.TaxIdInUse : payer?.TaxId),
    order: payer ? orderOf(payer) : [],
    isAutomatic: payer !== undefined && payer.ElectronicClaims !== "Held",
    isMedicaid,
    Notes: payer?.Notes ?? "",
  };
}

export const idsIn = (typed: string): readonly string[] | null => {
  const ids = typed
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
  const isGood = ids.every((one) => /^[A-Za-z0-9]{1,20}$/.test(one));
  return isGood && new Set(ids.map((one) => one.toUpperCase())).size === ids.length ? ids : null;
};
const faxDigits = (typed: string): string => typed.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const hasAddress = ({ Address, Address2, City, State, Zip }: PayerDraft): boolean =>
  [Address, Address2, City, State, Zip].some((one) => one.trim() !== "");
const taxDigits = (typed: string): string => typed.replace(/[-\s]/g, "");

export function payerFault(draft: PayerDraft, isNew: boolean): string | null {
  const ids = idsIn(draft.ids);
  if (!ids) return "Payer IDs are letters and digits, at most 20 each, separated by commas, none twice.";
  if (isNew && !draft.Name.trim()) return "Please enter the payer's name (at most 100 characters).";
  const fax = faxDigits(draft.fax);
  if (draft.fax.trim() && fax.length !== 10) return "The claims fax number is a 10-digit phone number.";
  const hasCarriers = draft.CarrierNums.length > 0;
  if (!hasCarriers) {
    const isZip = /^\d{5}(-?\d{4})?$/.test(draft.Zip.trim());
    const isWhole = draft.Address.trim() && draft.City.trim() && /^[A-Za-z]{2}$/.test(draft.State.trim()) && isZip;
    if (hasAddress(draft) && !isWhole)
      return "The claims mailing address needs a street address and a city (at most 100 characters each), a two-letter state and a ZIP code of 5 or 9 digits.";
    if (draft.tax.trim() && !/^\d{9}$/.test(taxDigits(draft.tax))) return "The tax ID is nine digits (00-0000000).";
  }
  if (draft.Notes.trim().length > 1000) return "The notes are at most 1000 characters.";
  if (draft.isMedicaid && ids.length === 0) return "A Medicaid payer needs a payer ID.";
  const hasWay = fax !== "" || hasCarriers || hasAddress(draft);
  return isNew && (!hasWay || (ids.length === 0 && !hasCarriers))
    ? "A payer the practice adds needs a claims fax number or a claims mailing address, and payer IDs or carriers, so its claims can be routed."
    : null;
}

/** All of it as the API takes it. With carriers the address and the tax ID are theirs, and nothing of the kind is sent. */
export function payerBody(draft: PayerDraft) {
  const hasCarriers = draft.CarrierNums.length > 0;
  const zip = draft.Zip.trim();
  const fax = faxDigits(draft.fax);
  return {
    PayerIds: [...(idsIn(draft.ids) ?? [])],
    CarrierNums: [...draft.CarrierNums],
    FaxNumber: fax ? `+1${fax}` : null,
    Address:
      hasCarriers || !hasAddress(draft)
        ? null
        : {
            Name: draft.Name.trim().slice(0, 100),
            Address: draft.Address.trim(),
            Address2: draft.Address2.trim() || null,
            City: draft.City.trim(),
            State: draft.State.trim().toUpperCase(),
            Zip: /^\d{9}$/.test(zip) ? `${zip.slice(0, 5)}-${zip.slice(5)}` : zip,
          },
    TaxId: hasCarriers ? null : taxDigits(draft.tax) || null,
    Notes: draft.Notes.trim() || null,
  };
}

/** What a payer's carriers mean for its claims (OpenPmsApiPayers.GetCarrierNotes). */
export function carrierNotes(
  carriers: readonly Pick<ListRows["Carriers"], "CarrierNum" | "CarrierName" | "ElectID" | "NoSendElect">[],
  ids: readonly string[],
): readonly string[] {
  if (carriers.length === 0) return ["No carriers: the claims address and tax ID are typed here."];
  const some = carriers.toSorted((one, other) => one.CarrierNum - other.CarrierNum);
  const isTheirs = (id: string) => ids.some((one) => one.toUpperCase() === id.toUpperCase());
  return [
    "Claims follow the electronic ID on each claim. A claim is mailed to its own carrier's address.",
    ...some
      .filter(({ ElectID }) => ElectID && !isTheirs(ElectID))
      .map(
        (one) => `${one.CarrierName}: its claims go by its electronic ID ${one.ElectID} to the payer that holds it.`,
      ),
    ...some
      .filter(({ NoSendElect }) => NoSendElect !== "SendElect")
      .map(({ CarrierName, NoSendElect }) =>
        NoSendElect === "NoSendSecondaryElect"
          ? `${CarrierName}: secondary claims printed in the office (Edit Carrier: Don't Send Secondary Claims Electronically)`
          : `${CarrierName}: claims printed in the office (Edit Carrier: Don't Send Claims Electronically)`,
      ),
  ];
}

/** Where the address and the tax ID in use come from. */
export function sourcesOf(
  payer: Payer | undefined,
  nameOf: (carrier: number) => string | undefined,
): { address: string; tax: string } {
  const from = (key: number | null | undefined, name?: string) => (key && nameOf(key)) || name || "a carrier";
  const { AddressInUse, AddressCarrierNum, AddressesDiffer, TaxIdInUse, TaxIdCarrierNum, TaxIdsDiffer } = payer ?? {};
  return {
    address: !AddressInUse
      ? "No carrier of this payer has a complete address: set it in Edit Carrier."
      : `From ${from(AddressCarrierNum, AddressInUse.Name)}${
          AddressesDiffer ? "; the carriers' addresses differ: each claim is mailed to its own carrier's" : ""
        }.`,
    tax: !TaxIdInUse
      ? "No carrier of this payer has a tax ID: set it in Edit Carrier."
      : `From ${from(TaxIdCarrierNum)}${
          TaxIdsDiffer ? "; the carriers' tax IDs differ: this one, the first carrier's, is used" : ""
        }.`,
  };
}

/** What a payer loses of its own with its first carrier, in words. Blank when there is nothing. */
export function lostWith(draft: PayerDraft, CarrierNums: readonly number[]): string {
  if (draft.CarrierNums.length > 0 || CarrierNums.length === 0) return "";
  const address = [draft.Address, draft.Address2, draft.City, `${draft.State.trim()} ${draft.Zip.trim()}`]
    .map((one) => one.trim())
    .filter(Boolean)
    .join(", ");
  return [address && `Address: ${address}`, draft.tax.trim() && `Tax ID: ${draft.tax.trim()}`]
    .filter(Boolean)
    .join(". ");
}

/** Of a payer that is there only what was changed. The IDs of one that the API made belong to its carriers. */
export function payerChange(draft: PayerDraft, first: PayerDraft): Schemas["ClearinghousePayerUpdate"] {
  const [now, before] = [payerBody(draft), payerBody(first)];
  const changed = Object.fromEntries(
    Object.entries(now).filter(([name, value]) => !isSame(value, before[name as keyof typeof before])),
  );
  return {
    ...changed,
    ...(!isSame(draft.order, first.order) && { ChannelOrder: [...draft.order] }),
    ...(draft.isAutomatic !== first.isAutomatic && {
      ElectronicClaims: draft.isAutomatic ? ("Automatic" as const) : ("Held" as const),
    }),
  };
}

// ---- Predeterminations: what the server's job has --------------------------------------------------------------------------------------

export interface FollowUp {
  PortionRiseTolerance: string;
  DaysBeforeAppointment: string;
  DefaultDaysToAnswer: string;
  AnswersMeasured: string;
  AnswersNeeded: string;
  TaskListNum: number;
}
const usual = {
  PortionRiseTolerance: 300,
  DaysBeforeAppointment: 2,
  DefaultDaysToAnswer: 7,
  AnswersMeasured: 20,
  AnswersNeeded: 5,
} as const;
type Name = keyof typeof usual;
const bounds: Readonly<Record<Name, readonly [min: number, max: number, fault: string]>> = {
  PortionRiseTolerance: [0, 1_000_000, "The tolerance is an amount of 0 or more."],
  DaysBeforeAppointment: [0, 30, "The working days before the appointment are 0 to 30."],
  DefaultDaysToAnswer: [1, 90, "The days a payer takes until it has answered enough are 1 to 90."],
  AnswersMeasured: [1, 200, "The answers measured are 1 to 200."],
  AnswersNeeded: [1, 200, "The answers a payer needs are 1 to 200."],
};
type Settings = Readonly<Record<string, unknown>>;
const names = Object.keys(usual) as Name[];

export const followUpOf = (settings: Settings): FollowUp => {
  const number = (name: Name) => (typeof settings[name] === "number" ? settings[name] : usual[name]);
  const task = settings.Task as { TaskListNum?: number } | null | undefined;
  return {
    ...(Object.fromEntries(
      names.map((name) => [name, name === "PortionRiseTolerance" ? number(name).toFixed(2) : String(number(name))]),
    ) as Record<Name, string>),
    TaskListNum: task?.TaskListNum ?? 0,
  };
};

export function followUpFault(draft: FollowUp): string | null {
  for (const name of names) {
    const [min, max, fault] = bounds[name];
    const typed = draft[name].replaceAll(",", "").trim();
    const pattern = name === "PortionRiseTolerance" ? /^\d+(\.\d{1,2})?$/ : /^\d+$/;
    if (!pattern.test(typed) || Number(typed) < min || Number(typed) > max) return fault;
  }
  return null;
}

/** What the job has beside these stays. */
export function followUpTo(draft: FollowUp, settings: Settings): Record<string, unknown> {
  const task = settings.Task as { PriorityDefNum?: number | null } | null | undefined;
  return {
    ...settings,
    ...Object.fromEntries(names.map((name) => [name, Number(draft[name].replaceAll(",", ""))])),
    Task: draft.TaskListNum ? { TaskListNum: draft.TaskListNum, PriorityDefNum: task?.PriorityDefNum || null } : null,
  };
}
