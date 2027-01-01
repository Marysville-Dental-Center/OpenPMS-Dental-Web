// SPDX-License-Identifier: AGPL-3.0-or-later
// One program link while it is changed (FormProgramLinkEdit.cs, ProgramProperties.cs): the settings of the practice and of each clinic, and what
// is saved of them. A clinic without a setting of its own has the practice's.
import type { Operations, Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Program = ListRows["Programs"];
export type Whole = Schemas["ProgramWhole"];
export type ToolBar = Schemas["EnumToolBar"];
type Setting = Schemas["ProgramSetting"];
type Body = Operations["saveProgramLink"]["Body"];

export const toolBars: readonly { value: ToolBar; text: string }[] = [
  { value: "AccountModule", text: "Account Module" },
  { value: "ApptModule", text: "Appointments" },
  { value: "ChartModule", text: "Chart Module" },
  { value: "ImagingModule", text: "Imaging Module" },
  { value: "FamilyModule", text: "Family Module" },
  { value: "TreatmentPlanModule", text: "Treatment Plan Module" },
  { value: "ClaimsSend", text: "Claims Send" },
  { value: "MainToolbar", text: "Main Toolbar" },
  { value: "ReportsMenu", text: "Reports Menu" },
];

/** Their services have ended. They stay in the list, but can't be enabled. */
export const isDiscontinued = ({ ProgName }: Pick<Program, "ProgName">): boolean =>
  ProgName === "DXCPatientCreditScore" || ProgName === "TrojanExpressCollect";
/** Without a setup of their own any more, or not yet. */
const hidden = ["AvaTax", "FHIR", "Glidewell"];
export const programsShown = (all: readonly Program[]): readonly Program[] =>
  all
    .filter(({ ProgName }) => !hidden.includes(ProgName))
    .toSorted((one, other) => one.ProgDesc.localeCompare(other.ProgDesc));

export interface Draft {
  Enabled: boolean;
  ProgDesc: string;
  Path: string;
  CommandLine: string;
  PluginDllName: string;
  Note: string;
  ButtonText: string;
  ButtonImage: string;
  FileTemplate: string;
  FilePath: string;
  bars: readonly ToolBar[];
  /** This computer's own path. */
  override: string;
  /** Only what was changed: by `keyOf`. */
  values: Readonly<Record<string, string>>;
  /** Typed passwords and keys; an empty text takes the stored one away. */
  secrets: Readonly<Record<string, string>>;
  /** Kept by the server itself, by its name and the clinic. */
  credentials: Readonly<Record<string, string>>;
  /** Settings of the practice that are saved with this link. */
  prefs: Readonly<Record<string, string>>;
  /** Clinics that have the practice's settings again. */
  removed: readonly number[];
}

export const keyOf = (clinic: number, name: string): string => `${clinic}|${name}`;
const partsOf = (key: string): { ClinicNum: number; PropertyDesc: string } => {
  const at = key.indexOf("|");
  return { ClinicNum: Number(key.slice(0, at)), PropertyDesc: key.slice(at + 1) };
};

export const draftOf = (whole: Whole | null, computer: string): Draft => ({
  Enabled: whole?.Enabled ?? false,
  ProgDesc: whole?.ProgDesc ?? "",
  Path: whole?.Path ?? "",
  CommandLine: whole?.CommandLine ?? "",
  PluginDllName: whole?.PluginDllName ?? "",
  Note: whole?.Note ?? "",
  ButtonText: whole?.ButtonText ?? "",
  ButtonImage: whole?.ButtonImage ?? "",
  FileTemplate: whole?.FileTemplate ?? "",
  FilePath: whole?.FilePath ?? "",
  bars: whole?.ToolBars ?? [],
  override:
    whole?.PathOverrides?.find(({ ComputerName }) => computer && ComputerName?.toLowerCase() === computer.toLowerCase())
      ?.Path ?? "",
  values: {},
  secrets: {},
  credentials: {},
  prefs: {},
  removed: [],
});

const rowOf = (whole: Whole | null, clinic: number, name: string): Setting | undefined =>
  whole?.Properties?.find((one) => one.ClinicNum === clinic && one.PropertyDesc === name);

/** As it counts there now, with what was changed. */
export function valueAt(whole: Whole | null, draft: Draft, clinic: number, name: string): string {
  const typed = draft.values[keyOf(clinic, name)];
  if (typed !== undefined) return typed;
  const own = clinic > 0 && !draft.removed.includes(clinic) ? rowOf(whole, clinic, name) : undefined;
  if (own) return own.Value ?? "";
  return draft.values[keyOf(0, name)] ?? rowOf(whole, 0, name)?.Value ?? "";
}

/** A change for the practice goes along to the clinics that have had the same. */
export function withValue(whole: Whole | null, draft: Draft, clinic: number, name: string, value: string): Draft {
  const values: Record<string, string> = { ...draft.values, [keyOf(clinic, name)]: value };
  const before = rowOf(whole, 0, name)?.Value ?? "";
  if (clinic === 0)
    for (const one of whole?.Properties ?? [])
      if (one.ClinicNum > 0 && one.PropertyDesc === name && one.Value === before)
        values[keyOf(one.ClinicNum, name)] = value;
  return { ...draft, values };
}

/** What is known of a password or a key. It is never shown. */
export function secretState(
  whole: Whole | null,
  draft: Draft,
  clinic: number,
  name: string,
): "set" | "practice" | "none" | "cleared" {
  const typed = draft.secrets[keyOf(clinic, name)];
  if (typed === "") return "cleared";
  const own = draft.removed.includes(clinic) ? undefined : rowOf(whole, clinic, name);
  if (own?.IsSet) return "set";
  return clinic > 0 && rowOf(whole, 0, name)?.IsSet ? "practice" : "none";
}
export const hasSecret = (whole: Whole | null, draft: Draft, clinic: number, name: string): boolean => {
  const typed = draft.secrets[keyOf(clinic, name)] ?? draft.secrets[keyOf(0, name)];
  return typed === undefined ? ["set", "practice"].includes(secretState(whole, draft, clinic, name)) : typed !== "";
};

/** Which clinics have settings of their own. */
export const ownClinics = (whole: Whole | null, draft: Draft): readonly number[] => [
  ...new Set(
    [
      ...(whole?.Properties ?? [])
        .filter(({ ClinicNum }) => !draft.removed.includes(ClinicNum))
        .map((one) => one.ClinicNum),
      ...Object.keys({ ...draft.values, ...draft.secrets }).map((key) => partsOf(key).ClinicNum),
    ].filter((clinic) => clinic > 0),
  ),
];

/** Only what differs from what is stored. */
export function bodyOf(whole: Whole | null, draft: Draft, computer: string): Body {
  const first = draftOf(whole, computer);
  const plain = [
    "Enabled",
    "ProgDesc",
    "Path",
    "CommandLine",
    "PluginDllName",
    "Note",
    "ButtonText",
    "ButtonImage",
    "FileTemplate",
    "FilePath",
  ] as const;
  const changed = Object.fromEntries(
    plain.filter((name) => !whole || draft[name] !== first[name]).map((name) => [name, draft[name]]),
  ) as Partial<Body>;
  const areBars = JSON.stringify(draft.bars.toSorted()) !== JSON.stringify(first.bars.toSorted());
  const Properties = Object.entries(draft.values).flatMap(([key, Value]) => {
    const { ClinicNum, PropertyDesc } = partsOf(key);
    const own = draft.removed.includes(ClinicNum) ? undefined : rowOf(whole, ClinicNum, PropertyDesc);
    // No empty setting of its own where neither the clinic nor the practice has one.
    const isNothing = !own && Value === "" && valueAt(whole, draft, 0, PropertyDesc) === "";
    return (own?.Value ?? null) === Value || isNothing ? [] : { PropertyDesc, ClinicNum, Value };
  });
  const Secrets = Object.entries(draft.secrets).flatMap(([key, Value]) => {
    const { ClinicNum, PropertyDesc } = partsOf(key);
    const alike =
      ClinicNum === 0
        ? (whole?.Properties ?? []).filter(
            (one) =>
              one.PropertyDesc === PropertyDesc &&
              one.ClinicNum > 0 &&
              one.IsSameAsPractice &&
              !(keyOf(one.ClinicNum, PropertyDesc) in draft.secrets),
          )
        : [];
    return [
      { PropertyDesc, ClinicNum, Value },
      ...alike.map((one) => ({ PropertyDesc, ClinicNum: one.ClinicNum, Value })),
    ];
  });
  const removed = draft.removed.filter((clinic) => whole?.Properties?.some(({ ClinicNum }) => ClinicNum === clinic));
  return {
    ...(whole?.ProgramNum && { ProgramNum: whole.ProgramNum }),
    ...changed,
    ...((areBars || (!whole && draft.bars.length > 0)) && { ToolBars: [...draft.bars] }),
    ...(computer &&
      draft.override !== first.override && { PathOverride: { ComputerName: computer, Path: draft.override } }),
    ...(Properties.length > 0 && { Properties }),
    ...(Secrets.length > 0 && { Secrets }),
    ...(removed.length > 0 && { RemoveClinicNums: [...removed] }),
    ...(Object.keys(draft.prefs).length > 0 && { Preferences: draft.prefs as NonNullable<Body["Preferences"]> }),
  };
}
