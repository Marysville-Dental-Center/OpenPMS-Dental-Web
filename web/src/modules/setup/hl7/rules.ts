// SPDX-License-Identifier: AGPL-3.0-or-later
// An HL7 definition while somebody changes it: its head, and its messages with their segments and fields, which are saved together. After the Windows
// app (FormHL7DefEdit.cs, FormHL7DefMessageEdit.cs, FormHL7DefSegmentEdit.cs, FormHL7DefFieldEdit.cs, HL7DefEdit.cs). docs/pages/hl7.md.
import type { Operations, Schemas } from "../../../api/types";
import { hasFeature } from "../../../app/picking/server";

/** What a server with the HL7 features answers and takes beside what the page's types have. It goes when the specification has it. */
interface Newer {
  Exchange?: {
    IsRunning: boolean;
    DateTLastContact: string | null;
    Problem: string | null;
    ProblemText: string | null;
  };
  /** IP addresses from which messages may come over TCP. */
  AllowedAddresses?: string[];
}
export type Whole = Schemas["HL7DefWhole"] & Newer;
export type InternalType = Schemas["HL7InternalType"];
export type Body = Operations["saveHL7Def"]["Body"] & Pick<Newer, "AllowedAddresses">;

/** That of a medical laboratory: it stands beside the other one. */
export const lab: InternalType = "MedLabv2_3";
export const isLab = ({ InternalType }: { InternalType?: InternalType | undefined }): boolean => InternalType === lab;

/** Which kinds of definitions this server exchanges the messages of itself. */
export interface Served {
  ordinary: boolean;
  lab: boolean;
}
export const servedBy = (parts: Schemas["SystemCapabilities"]["Parts"]): Served => ({
  ordinary: hasFeature(parts, "/hl7msgs", "Hl7Interface"),
  lab: hasFeature(parts, "/hl7msgs", "Hl7MedLab"),
});

/** `at` tells the rows apart as long as they are on the page: a new one has no number yet. */
export interface FieldRow {
  at: number;
  HL7DefFieldNum: number | null;
  OrdinalPos: number;
  /** One of the program's list, or empty beside a fixed text. */
  FieldName: string;
  FixedText: string;
  DataType: Schemas["DataTypeHL7"];
  TableId: string;
}
export interface SegmentRow {
  at: number;
  HL7DefSegmentNum: number | null;
  SegmentName: Schemas["SegmentNameHL7"];
  ItemOrder: number;
  CanRepeat: boolean;
  IsOptional: boolean;
  Note: string;
  Fields: readonly FieldRow[];
}
export interface MessageRow {
  at: number;
  HL7DefMessageNum: number | null;
  MessageType: Schemas["MessageTypeHL7"];
  MessageStructure: Schemas["MessageStructureHL7"];
  EventType: Schemas["EventTypeHL7"];
  InOrOut: Schemas["InOutHL7"];
  ItemOrder: number;
  Note: string;
  Segments: readonly SegmentRow[];
}

let given = 0;
export const newAt = (): number => {
  given += 1;
  return given;
};

export interface Draft {
  Description: string;
  IsEnabled: boolean;
  ModeTx: Schemas["ModeTxHL7"];
  IncomingFolder: string;
  OutgoingFolder: string;
  IncomingPort: string;
  OutgoingIpPort: string;
  /** One in each line. */
  addresses: string;
  SftpInSocket: string;
  SftpUsername: string;
  /** Typed now. Empty: the stored one stays. */
  password: string;
  LabResultImageCat: number | null;
  FieldSeparator: string;
  RepetitionSeparator: string;
  ComponentSeparator: string;
  SubcomponentSeparator: string;
  EscapeCharacter: string;
  ShowDemographics: Schemas["HL7ShowDemographics"];
  ShowAppts: boolean;
  ShowAccount: boolean;
  IsQuadAsToothNum: boolean;
  HasLongDCodes: boolean;
  IsProcApptEnforced: boolean;
  Note: string;
  messages: readonly MessageRow[];
}

const messagesOf = (messages: Whole["Messages"], isNew: boolean): MessageRow[] =>
  (messages ?? []).map((message) => ({
    at: newAt(),
    HL7DefMessageNum: isNew ? null : (message.HL7DefMessageNum ?? null),
    MessageType: message.MessageType ?? "NotDefined",
    MessageStructure: message.MessageStructure ?? "NotDefined",
    EventType: message.EventType ?? "NotDefined",
    InOrOut: message.InOrOut ?? "Incoming",
    ItemOrder: message.ItemOrder ?? 0,
    Note: message.Note ?? "",
    Segments: (message.Segments ?? []).map((segment) => ({
      at: newAt(),
      HL7DefSegmentNum: isNew ? null : (segment.HL7DefSegmentNum ?? null),
      SegmentName: segment.SegmentName ?? "Unknown",
      ItemOrder: segment.ItemOrder ?? 0,
      CanRepeat: segment.CanRepeat ?? false,
      IsOptional: segment.IsOptional ?? false,
      Note: segment.Note ?? "",
      Fields: (segment.Fields ?? []).map((field) => ({
        at: newAt(),
        HL7DefFieldNum: isNew ? null : (field.HL7DefFieldNum ?? null),
        OrdinalPos: field.OrdinalPos ?? 0,
        FieldName: field.FieldName ?? "",
        FixedText: field.FixedText ?? "",
        DataType: field.DataType ?? "CE",
        TableId: field.TableId ?? "",
      })),
    })),
  }));

/** `isNew`: its messages get numbers of their own, as those of a copy and of a built-in one. */
export const draftOf = (whole: Whole, { isNew = false } = {}): Draft => ({
  Description: whole.Description ?? "",
  IsEnabled: whole.IsEnabled ?? false,
  ModeTx: isLab(whole) ? "Sftp" : (whole.ModeTx ?? "File"),
  IncomingFolder: whole.IncomingFolder ?? "",
  OutgoingFolder: whole.OutgoingFolder ?? "",
  IncomingPort: whole.IncomingPort ?? "",
  OutgoingIpPort: whole.OutgoingIpPort ?? "",
  addresses: (whole.AllowedAddresses ?? []).join("\n"),
  SftpInSocket: whole.SftpInSocket ?? "",
  SftpUsername: whole.SftpUsername ?? "",
  password: "",
  LabResultImageCat: whole.LabResultImageCat ?? null,
  FieldSeparator: whole.FieldSeparator ?? "|",
  RepetitionSeparator: whole.RepetitionSeparator ?? "~",
  ComponentSeparator: whole.ComponentSeparator ?? "^",
  SubcomponentSeparator: whole.SubcomponentSeparator ?? "&",
  EscapeCharacter: whole.EscapeCharacter ?? "\\",
  ShowDemographics: whole.ShowDemographics ?? "ChangeAndAdd",
  ShowAppts: whole.ShowAppts ?? false,
  ShowAccount: whole.ShowAccount ?? false,
  IsQuadAsToothNum: whole.IsQuadAsToothNum ?? false,
  HasLongDCodes: whole.HasLongDCodes ?? false,
  IsProcApptEnforced: whole.IsProcApptEnforced ?? false,
  Note: whole.Note ?? "",
  messages: messagesOf(whole.Messages, isNew),
});

const addressesOf = (text: string): string[] =>
  text
    .split(/[\s,;]+/)
    .map((one) => one.trim())
    .filter(Boolean);

/** The whole of it. What the chosen way doesn't use is emptied. `whole`: as it was read; without a number a new one is made. */
export function bodyOf(draft: Draft, whole: Whole, served: Served): Body {
  const { ModeTx, password, addresses, messages, ...head } = draft;
  const only = (mode: Draft["ModeTx"], value: string) => (ModeTx === mode ? value.trim() : "");
  const isSftp = ModeTx === "Sftp";
  return {
    ...head,
    HL7DefNum: whole.HL7DefNum ?? null,
    IsInternal: whole.IsInternal ?? false,
    ...(whole.InternalType && { InternalType: whole.InternalType }),
    ModeTx,
    IncomingFolder: ModeTx === "TcpIp" ? "" : draft.IncomingFolder.trim(),
    OutgoingFolder: only("File", draft.OutgoingFolder),
    IncomingPort: only("TcpIp", draft.IncomingPort),
    OutgoingIpPort: only("TcpIp", draft.OutgoingIpPort),
    SftpInSocket: only("Sftp", draft.SftpInSocket),
    SftpUsername: only("Sftp", draft.SftpUsername),
    // Left out, the stored one stays. Another way needs none.
    ...(isSftp
      ? password.trim() && { SftpPassword: password.trim() }
      : whole.SftpPasswordIsSet && { SftpPassword: "" }),
    ...(served.ordinary && !isLab(whole) && { AllowedAddresses: ModeTx === "TcpIp" ? addressesOf(addresses) : [] }),
    Messages: messages.map(({ at: _, Segments, ...message }) => ({
      ...message,
      Segments: Segments.map(({ at: _, Fields, ...segment }) => ({
        ...segment,
        Fields: Fields.map(({ at: _, ...field }) => field),
      })),
    })),
  };
}

/** An own one with the same messages, turned off. Its password is typed anew, as nobody is told the stored one. */
export const copyOf = (whole: Whole, served: Served): Body => {
  const from: Whole = { ...whole, IsInternal: false };
  delete from.HL7DefNum;
  delete from.SftpPasswordIsSet;
  return { ...bodyOf(draftOf(from, { isNew: true }), from, served), IsEnabled: false };
};

const isPort = (text: string) => /^\d{1,5}$/.test(text) && Number(text) >= 1 && Number(text) <= 65_535;
const isIpv4 = (text: string) =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(text) && text.split(".").every((part) => Number(part) <= 255);
const isAddress = (text: string) => isIpv4(text) || /^(?=.*:)[0-9a-f:.]{2,45}$/i.test(text);
const mostAddresses = 20;

/** Why one that is on can't be saved. One that is off always can. */
export function faultOf(draft: Draft, whole: Whole): string | null {
  if (!draft.Description.trim()) return "Enter a description.";
  if (!draft.IsEnabled) return null;
  const travel = { File: folderFault, TcpIp: tcpFault, Sftp: sftpFault }[draft.ModeTx](draft, whole);
  if (travel) return travel;
  for (const [name, mark] of [
    ["field separator", draft.FieldSeparator],
    ["repetition separator", draft.RepetitionSeparator],
    ["component separator", draft.ComponentSeparator],
    ["subcomponent separator", draft.SubcomponentSeparator],
    ["escape character", draft.EscapeCharacter],
  ] as const)
    if (mark.length !== 1) return `The ${name} must be a single character.`;
  const makesAppointments = draft.messages.some((one) => one.MessageType === "SIU" && one.InOrOut === "Incoming");
  if (!isLab(whole) && draft.ShowAppts && makesAppointments)
    return "The Appointments module should be hidden if there is an incoming SIU message, which makes appointments. Hide the module, or delete the message.";
  return null;
}

function folderFault({ IncomingFolder, OutgoingFolder }: Draft): string | null {
  if (!IncomingFolder.trim()) return "The inbound folder is empty.";
  if (!OutgoingFolder.trim()) return "The outbound folder is empty.";
  return null;
}

function tcpFault({ IncomingPort, OutgoingIpPort, addresses }: Draft): string | null {
  if (!isPort(IncomingPort.trim())) return "The inbound port must be a number from 1 to 65535.";
  const [address = "", port = "", ...more] = OutgoingIpPort.trim().split(":");
  if (more.length > 0 || !isIpv4(address) || !isPort(port))
    return "Outbound needs an IP address, a colon and a port, such as 192.168.0.23:5846.";
  const all = addressesOf(addresses);
  const wrong = all.find((one) => !isAddress(one));
  if (wrong) return `“${wrong}” is no IP address. Names and ranges aren't taken.`;
  return all.length > mostAddresses ? `At most ${mostAddresses} addresses.` : null;
}

function sftpFault({ SftpInSocket, SftpUsername, password }: Draft, whole: Whole): string | null {
  const [host = "", port, ...more] = SftpInSocket.trim().split(":");
  if (!host) return "The address of the SFTP server is empty.";
  if (more.length > 0 || (port !== undefined && !isPort(port)))
    return "The SFTP server needs an address, and a port after a colon, such as files.example.com:22.";
  if (!SftpUsername.trim()) return "The user name at the SFTP server is empty.";
  if (!password.trim() && !whole.SftpPasswordIsSet) return "The password at the SFTP server is empty.";
  // The server asks for it too: a stored password goes to no other server.
  if (!password.trim() && SftpInSocket.trim() !== (whole.SftpInSocket ?? ""))
    return "Another server needs the password typed again.";
  return null;
}

/** Messages, segments and fields by their numbers; those with the same stay as they were. */
export const inOrder = <Row>(rows: readonly Row[], orderOf: (row: Row) => number): readonly Row[] =>
  rows.toSorted((one, other) => orderOf(one) - orderOf(other));

/** The row in the place of the one with the same `at`, or at the end. */
export const withRow = <Row extends { at: number }>(rows: readonly Row[], row: Row): readonly Row[] =>
  rows.some(({ at }) => at === row.at) ? rows.map((one) => (one.at === row.at ? row : one)) : [...rows, row];

/** What the program can't do without in a message, for the message as it is to be. */
export function messageFault({ MessageType, MessageStructure, Segments }: MessageRow): string | null {
  if (MessageType === "NotDefined") return "Choose the kind of message.";
  if (MessageStructure === "NotDefined") return "Choose the structure.";
  // A new one gets its segments after it.
  if (Segments.length > 0 && Segments[0]?.SegmentName !== "MSH")
    return "The first segment in any message must be MSH, the message header.";
  return null;
}

const separators = "separators^~\\&";
export function segmentFault({ SegmentName, ItemOrder, Fields }: SegmentRow): string | null {
  if (!Number.isInteger(ItemOrder) || ItemOrder < 0) return "The order must be a number from 0.";
  if (SegmentName !== "MSH" || ItemOrder !== 0) return null;
  for (const { FieldName, OrdinalPos } of Fields) {
    if (FieldName === separators && OrdinalPos !== 1)
      return `The ${separators} field must be in position 1 of the message header segment.`;
    if (FieldName === "messageType" && OrdinalPos !== 8)
      return "The messageType field must be in position 8 of the message header segment.";
  }
  return null;
}

export function fieldFault({ OrdinalPos, FieldName, FixedText }: FieldRow): string | null {
  if (!Number.isInteger(OrdinalPos) || OrdinalPos < 0) return "The position must be a number from 0.";
  return !FieldName && !FixedText ? "Choose a field, or type a fixed text." : null;
}

/** What is wrong in the messages as a whole, when the definition is saved. */
export function treeFault(messages: readonly MessageRow[]): string | null {
  for (const message of messages) {
    const name = messageName(message);
    if (message.Segments[0]?.SegmentName !== "MSH")
      return `${name}: the first segment must be MSH, the message header.`;
    for (const segment of message.Segments) {
      const fault = segmentFault(segment);
      if (fault) return `${name}: ${fault}`;
    }
  }
  return null;
}

export const messageName = ({ MessageType, MessageStructure, InOrOut }: Partial<MessageRow>): string =>
  [MessageType, MessageStructure, InOrOut].filter(Boolean).join(", ");

export const modes: Readonly<Record<Draft["ModeTx"], string>> = { File: "Folders", TcpIp: "TCP", Sftp: "SFTP" };

/** In and out, for the list. */
export function wayOf(one: Whole): { incoming: string; outgoing: string } {
  if (one.ModeTx === "TcpIp") return { incoming: one.IncomingPort ?? "", outgoing: one.OutgoingIpPort ?? "" };
  if (one.ModeTx === "Sftp") return { incoming: one.SftpInSocket ?? "", outgoing: "" };
  return { incoming: one.IncomingFolder ?? "", outgoing: one.OutgoingFolder ?? "" };
}

const mostLetters = 20;
/** Of the name that the program's messages give as their sending application (Hl7SendingApplication.cs). Empty is the program's own. */
export function sendingFault(name: string): string | null {
  const text = name.trim();
  if (text.length > mostLetters) return `The name may not be longer than ${mostLetters} characters.`;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: those are what it looks for
  if (/[\u0000-\u001f\u007f]/.test(text)) return "The name has a character that can't be printed.";
  return /[|^~\\&]/.test(text) ? "The name may not have | ^ ~ \\ or &, which separate the parts of a message." : null;
}
