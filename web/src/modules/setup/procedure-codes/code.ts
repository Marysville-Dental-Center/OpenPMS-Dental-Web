// SPDX-License-Identifier: AGPL-3.0-or-later
// A procedure code as one edits it, what it can't be saved with (FormProcCodeEdit.cs), and a new one (FormProcCodeNew.cs).
import type { Operations, Schemas } from "../../../api/types";
import { codeOf } from "../codes";
import { changed } from "../table";
import type { Code, Def } from "./list";

const edited = [
  "Descript",
  "AbbrDesc",
  "ProcTime",
  "ProcCat",
  "TreatArea",
  "NoBillIns",
  "IsProsth",
  "DefaultNote",
  "IsHygiene",
  "AlternateCode1",
  "MedicalCode",
  "IsTaxed",
  "PaintType",
  "GraphicColor",
  "LaymanTerm",
  "BaseUnits",
  "SubstitutionCode",
  "SubstOnlyIf",
  "DrugNDC",
  "RevenueCodeDefault",
  "ProvNumDefault",
  "IsRadiology",
  "DefaultClaimNote",
  "DefaultTPNote",
  "BypassGlobalLock",
  "PaintText",
  "AreaAlsoToothRange",
  "DiagnosticCodes",
] as const satisfies readonly (keyof Code)[];

type Fields = Pick<Code, (typeof edited)[number]>;
export type Draft = Omit<Fields, "BaseUnits" | "BypassGlobalLock" | "DiagnosticCodes"> & {
  baseUnits: string;
  bypasses: boolean;
  icds: readonly string[];
};

export const treatAreas: readonly Schemas["TreatmentArea"][] = [
  "None",
  "Surf",
  "Tooth",
  "Mouth",
  "Quad",
  "Sextant",
  "Arch",
  "ToothRange",
];
export const paintTypes: readonly Schemas["ToothPaintingType"][] = [
  "None",
  "Extraction",
  "Implant",
  "RCT",
  "PostBU",
  "FillingDark",
  "FillingLight",
  "CrownDark",
  "CrownLight",
  "BridgeDark",
  "BridgeLight",
  "DentureDark",
  "DentureLight",
  "Sealant",
  "Veneer",
  "Text",
  "RetainedRoot",
  "SpaceMaintainer",
  "TextBelow",
];
export const onlyIfs: readonly Schemas["SubstitutionCondition"][] = [
  "Always",
  "Molar",
  "SecondMolar",
  "Never",
  "Posterior",
];

export const draftOf = (code: Code): Draft => {
  const { BaseUnits, BypassGlobalLock, DiagnosticCodes, ...rest } = Object.fromEntries(
    edited.map((name) => [name, code[name]]),
  ) as Fields;
  return {
    ...rest,
    baseUnits: String(BaseUnits ?? 0),
    bypasses: BypassGlobalLock === "BypassIfZero",
    icds: DiagnosticCodes.split(",").filter(Boolean),
  };
};

/** The text of a paint type is drawn only for these. */
export const hasPaintText = ({ PaintType }: Draft): boolean => PaintType === "Text" || PaintType === "TextBelow";
export const canHaveRange = (area: Schemas["TreatmentArea"]): boolean => area === "Arch" || area === "Quad";

const mostTime = 24;
export const mostIcds = 4;

export function faultOf(draft: Draft, codes: readonly Code[]): string | null {
  const isCode = (code: string) => codes.some(({ ProcCode }) => ProcCode === code);
  if (draft.MedicalCode && !isCode(draft.MedicalCode))
    return "Invalid medical code. It must refer to an existing procedure code entered separately.";
  if (draft.SubstitutionCode && !isCode(draft.SubstitutionCode))
    return "Invalid substitution code. It must refer to an existing procedure code entered separately.";
  if (!/^\d+$/.test(draft.baseUnits.trim()) || Number(draft.baseUnits) > 255)
    return "Base Units is a whole number from 0 to 255.";
  if (draft.ProcTime.length > mostTime) return `The time pattern can't have more than ${mostTime} steps.`;
  if (draft.icds.length > mostIcds) return "Cannot have more than 4 ICD-10 codes.";
  return null;
}

const rowOf = ({ baseUnits, bypasses, icds, ...rest }: Draft): Omit<Fields, "BypassGlobalLock"> & { by: boolean } => ({
  ...rest,
  BaseUnits: Number(baseUnits),
  DiagnosticCodes: icds.join(","),
  by: bypasses,
});

/** Only what was changed. */
export function requestOf(draft: Draft, first: Draft): Schemas["ProcedureCodeUpdate"] {
  const { by, ...rest } = changed(rowOf(draft), rowOf(first));
  return { ...rest, ...(by !== undefined && { BypassGlobalLock: by ? "BypassIfZero" : "NeverBypass" }) };
}

// ---- A new one ----------------------------------------------------------------------------------------------------------------------

/** Commas and hyphens stand between codes where there are several. */
export const codeTextFault = (code: string): string | null =>
  !code
    ? "Code not allowed to be blank."
    : code.length > 15
      ? `Codes can't be longer than 15 characters: ${code}`
      : /[,\-\u2011]/.test(code)
        ? `Codes can't contain commas or hyphens: ${code}`
        : null;

export interface NewCode {
  ProcCode: string;
  Descript: string;
  AbbrDesc: string;
  NoBillIns: boolean;
  IsHygiene: boolean;
  IsProsth: boolean;
  PaintType: Schemas["ToothPaintingType"];
  TreatArea: Schemas["TreatmentArea"];
  ProcCat: number;
}

type Given = [name: string, more?: Partial<NewCode>, category?: string];
const words = (Descript: string, AbbrDesc: string, more: Partial<NewCode> = {}) => ({ Descript, AbbrDesc, ...more });
const hygiene = { IsHygiene: true };
const prosthesis = { IsProsth: true };
const surface = { TreatArea: "Surf" } as const;
const tooth = { TreatArea: "Tooth" } as const;
const dark = { ...surface, PaintType: "FillingDark" } as const;
const light = { ...surface, PaintType: "FillingLight" } as const;
const crown = { ...tooth, ...prosthesis, PaintType: "CrownLight" } as const;
const bridge = { ...tooth, ...prosthesis, PaintType: "BridgeLight" } as const;

/** What the program fills in for each kind, and the category with this name, where the practice has it. */
export const kinds: readonly Given[] = [
  ["none"],
  ["Exam", words("Exam", "Ex"), "Exams & Xrays"],
  ["Xray", words("Intraoral Periapical Film", "PA", hygiene), "Exams & Xrays"],
  ["Prophy", words("Prophy, Adult", "Pro", hygiene), "Cleanings"],
  ["Fluoride", words("Fluoride", "Flo", hygiene), "Cleanings"],
  ["Sealant", words("Sealant", "Seal", { ...hygiene, ...tooth, PaintType: "Sealant" }), "Fillings"],
  ["Amalgam", words("Amalgam-1 Surf", "A1", dark), "Fillings"],
  ["Composite, Anterior", words("Composite-1 Surf, Anterior", "C1", light), "Fillings"],
  ["Composite, Posterior", words("Composite-1 Surf, Posterior", "C1(P)", light), "Fillings"],
  ["Buildup/Post", words("Build Up", "BU", { ...tooth, PaintType: "PostBU" }), "Fillings"],
  ["Pulpotomy", words("Pulpotomy", "Pulp", { ...tooth, NoBillIns: true }), "Endo"],
  ["RCT", words("Root Canal, Anterior", "RCT-Ant", { ...tooth, PaintType: "RCT" }), "Endo"],
  ["SRP", words("Scaling & Root Planing, Quadrant", "SRP", { ...hygiene, TreatArea: "Quad" }), "Perio"],
  [
    "Denture",
    words("Maxillary Denture", "MaxDent", { ...prosthesis, PaintType: "DentureLight", TreatArea: "Arch" }),
    "Dentures",
  ],
  [
    "RPD",
    words("Maxillary RPD", "MaxRPD", { ...prosthesis, PaintType: "DentureLight", TreatArea: "ToothRange" }),
    "Dentures",
  ],
  ["Denture Repair", words("Repair Broken Denture", "RepairDent"), "Dentures"],
  ["Reline", words("Reline Max Denture Chairside", "RelMaxDntChair", { TreatArea: "Arch" }), "Dentures"],
  ["Ceramic Inlay", words("Ceramic Inlay-1 Surf", "CerInlay1", light), "Cosmetic"],
  ["Metallic Inlay", words("Metallic Inlay-1 Surf", "MetInlay1", dark), "Fillings"],
  ["Whitening", words("Whitening Tray", "White", { NoBillIns: true, TreatArea: "Arch" }), "Cosmetic"],
  ["All-Ceramic Crown", words("All-Ceramic Crown", "AllCerCrn", crown), "Crown & Bridge"],
  ["PFM Crown", words("PFM Crown", "PFM", crown), "Crown & Bridge"],
  ["Full Gold Crown", words("Full Gold Crown", "FGCrn", { ...crown, PaintType: "CrownDark" }), "Crown & Bridge"],
  ["Bridge Pontic or Retainer - Ceramic", words("Bridge Pontic, Ceramic", "PontCeram", bridge), "Crown & Bridge"],
  ["Bridge Pontic or Retainer - PFM", words("Bridge Pontic, PFM", "PontPFM", bridge), "Crown & Bridge"],
  [
    "Bridge Pontic or Retainer - Metal",
    words("Bridge Pontic, Cast Noble Metal", "PontCastNM", { ...bridge, PaintType: "BridgeDark" }),
    "Crown & Bridge",
  ],
  ["Extraction", words("Extraction", "Ext", { ...tooth, PaintType: "Extraction" }), "Oral Surgery"],
  ["Ortho", words("Comprehensive Ortho, Adult", "CompOrthoAdlt"), "Ortho"],
  ["Nitrous", words("Nitrous Oxide, Under 1 hour", "Nitrous30"), "Misc"],
];

/** As the program fills the window for a kind. `categories`: those that aren't hidden. */
export function newOf(kind: number, categories: readonly Def[]): NewCode {
  const [, more, category] = kinds[kind] ?? [];
  const own = categories.find(({ ItemName }) => ItemName === category) ?? categories[0];
  return {
    ProcCode: kind ? "D" : "",
    Descript: "",
    AbbrDesc: "",
    NoBillIns: false,
    IsHygiene: false,
    IsProsth: false,
    PaintType: "None",
    TreatArea: "None",
    ...more,
    ProcCat: own?.DefNum ?? 0,
  };
}

export function newFault(draft: NewCode, codes: readonly Code[]): string | null {
  const fault = codeTextFault(draft.ProcCode);
  if (fault) return fault;
  if (codeOf(codes, draft.ProcCode)) return "That code already exists.";
  if (!draft.Descript) return "Description not allowed to be blank.";
  if (!draft.AbbrDesc) return "Abbreviation not allowed to be blank.";
  if (!draft.ProcCat) return "There is no category for procedure codes. Add one in Definitions first.";
  return null;
}

export type CodeCreate = Operations["createProcedureCode"]["Body"];
