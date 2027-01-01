// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of codes as a file, in the form of the Windows app (FormProcCodes2.cs, Export and Import), so that each can read the other's.
import type { Operations, Schemas } from "../../../api/types";
import { codeTextFault } from "./code";
import type { Code, Def } from "./list";

type Kind = "text" | "number" | "boolean";
/** The names and their order in the file. The category is not in it, as the program leaves it out too. */
const names = {
  CodeNum: "number",
  ProcCode: "text",
  Descript: "text",
  AbbrDesc: "text",
  ProcTime: "text",
  ProcCat: "number",
  TreatArea: "text",
  NoBillIns: "boolean",
  IsProsth: "boolean",
  DefaultNote: "text",
  IsHygiene: "boolean",
  GTypeNum: "number",
  AlternateCode1: "text",
  MedicalCode: "text",
  IsTaxed: "boolean",
  PaintType: "text",
  LaymanTerm: "text",
  IsCanadianLab: "boolean",
  PreExisting: "boolean",
  BaseUnits: "number",
  SubstitutionCode: "text",
  SubstOnlyIf: "text",
  IsMultiVisit: "boolean",
  DrugNDC: "text",
  RevenueCodeDefault: "text",
  ProvNumDefault: "number",
  CanadaTimeUnits: "number",
  IsRadiology: "boolean",
  DefaultClaimNote: "text",
  DefaultTPNote: "text",
  BypassGlobalLock: "text",
  TaxCode: "text",
  PaintText: "text",
  AreaAlsoToothRange: "boolean",
  DiagnosticCodes: "text",
  GraphicColor: "number",
} as const satisfies Partial<Record<keyof Code, Kind>>;

const mark = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#xD;");

/** The default provider stays here: another practice has other numbers. */
export function toFile(codes: readonly Code[]): string {
  const lines = codes
    .filter(({ ProcCode }) => ProcCode !== "")
    .map((code) => {
      const fields = Object.keys(names).map((name) => {
        const value = name === "ProvNumDefault" ? 0 : (code[name as keyof Code] ?? "");
        return `    <${name}>${mark(String(value))}</${name}>`;
      });
      return ["  <ProcedureCode>", ...fields, "  </ProcedureCode>"].join("\n");
    });
  return ['<?xml version="1.0" encoding="utf-8"?>', "<ArrayOfProcedureCode>", ...lines, "</ArrayOfProcedureCode>"]
    .join("\n")
    .concat("\n");
}

type Import = Operations["applyProcedureCodeImport"]["Body"];
export interface FromFile {
  request: Import;
  /** Why some of the codes are left out. */
  refused: readonly string[];
}

const readValue = (kind: Kind, text: string): string | number | boolean =>
  kind === "number" ? Number(text) || 0 : kind === "boolean" ? text.trim() === "true" || text.trim() === "1" : text;

/** Nothing when it isn't such a file. Each code once; the category by its name here, as the file has only a number. */
export function fromFile(text: string, defs: readonly Def[]): FromFile | null {
  const read = new DOMParser().parseFromString(text, "application/xml");
  if (read.documentElement.nodeName !== "ArrayOfProcedureCode" || read.querySelector("parsererror")) return null;
  const refused: string[] = [];
  const seen = new Set<string>();
  const Adds: NonNullable<Import["Adds"]>[number][] = [];
  for (const element of read.documentElement.children) {
    if (element.nodeName !== "ProcedureCode") return null;
    const Code: Record<string, string | number | boolean> = {};
    for (const field of element.children) {
      const kind = names[field.nodeName as keyof typeof names];
      if (kind) Code[field.nodeName] = readValue(kind, field.textContent ?? "");
    }
    const code = String(Code.ProcCode ?? "");
    const fault = codeTextFault(code);
    if (fault) refused.push(fault);
    if (fault || seen.has(code)) continue;
    seen.add(code);
    const category = defs.find(({ DefNum }) => DefNum === Code.ProcCat)?.ItemName ?? "";
    for (const name of ["CodeNum", "ProcCat", "ProvNumDefault"]) delete Code[name];
    Adds.push({ CategoryName: category, Code: Code as Schemas["ProcedureCode"] });
  }
  return { request: { Source: "Xml", Adds }, refused };
}
