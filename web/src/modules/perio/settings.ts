// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice and the person have chosen for the perio chart, from the lists of the app.
import type { Operations } from "../../api/types";
import { defsOf, isPrefOn, type ListRows, type Lists, prefOf } from "../../app/lists";
import { fromArgb } from "../../ui/colors";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import type { Sequence } from "./advance";
import type { Flag } from "./chart";
import type { Previous } from "./exams";
import type { GraphicalColors } from "./graphical/scene";
import type { Kind } from "./places";
import type { Limits } from "./red";

export const listNames = ["Defs", "ForkSettings", "Prefs", "Providers", "UserOdPrefs"] as const;
export type PerioLists = Lists<(typeof listNames)[number]>;

export const limitPrefs: Readonly<Record<Kind, string>> = {
  Probing: "PerioRedProb",
  MGJ: "PerioRedMGJ",
  GingMargin: "PerioRedGing",
  CAL: "PerioRedCAL",
  Furcation: "PerioRedFurc",
  Mobility: "PerioRedMob",
  AttGing: "PerioRedAttGing",
};
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

export interface Settings {
  readonly limits: Limits;
  readonly usesRecession: boolean;
  /** There are default depths for a new exam, one digit for each of the 192 sites. */
  readonly hasDefault: boolean;
  /** Saved while one types. The practice can switch it off; then the exam is saved when one leaves it. */
  readonly savesWhileTyping: boolean;
  readonly numbering: Numbering;
  /** The practice's own colors of the marks. */
  readonly colors: Readonly<Record<Flag, string | undefined>>;
  /** Those of the drawing, which the practice sets for it. */
  readonly graphical: GraphicalColors;
  readonly provider: (ProvNum: number | null | undefined) => string;
  /** For Edit Perio Date: those that aren't hidden, and the exam's own. */
  readonly providersFor: (ProvNum: number | null | undefined) => readonly { ProvNum: number; name: string }[];
  readonly sequence: Sequence;
  readonly previous: Previous;
}

/** A whole number; nothing for an empty or unreadable value. */
const whole = (text: string): number | null => (/^\s*-?\d+\s*$/.test(text) ? Number(text) : null);

/** Where the marks' colors stand among the definitions of Misc Colors, hidden ones counted. The place says what a color is for, not its name. */
const colorAt: Readonly<Record<Flag, number>> = { bleeding: 1, suppuration: 2, plaque: 4, calculus: 5 };

export function settingsOf(lists: PerioLists): Settings {
  const { Defs, ForkSettings, Prefs, Providers, UserOdPrefs } = lists;
  const limit = (kind: Kind) => whole(prefOf(Prefs, limitPrefs[kind]));
  const usual = (kind: Kind) => limit(kind) ?? 0;
  const chosen = (kind: ListRows["UserOdPrefs"]["FkeyType"]) =>
    UserOdPrefs.find((one) => one.FkeyType === kind)?.ValueString === "1";
  const seconds = whole(ForkSettings.find((one) => one.SettingKey === "PerioAutoSaveSeconds")?.SettingValue ?? "");
  const colors = defsOf(Defs, "MiscColors", { withHidden: true });
  const color = (flag: Flag) => {
    const def = colors[colorAt[flag]];
    return def && fromArgb(def.ItemColor);
  };
  const own = (name: string) => fromArgb(whole(prefOf(Prefs, name)) ?? 0) ?? "#000000";
  const name = ({ Abbr, IsHidden }: ListRows["Providers"]) => `${Abbr}${IsHidden ? " (hidden)" : ""}`;
  return {
    limits: {
      Probing: usual("Probing"),
      MGJ: usual("MGJ"),
      GingMargin: usual("GingMargin"),
      CAL: usual("CAL"),
      Furcation: usual("Furcation"),
      Mobility: usual("Mobility"),
      AttGing: limit("AttGing"),
    },
    usesRecession: isPrefOn(Prefs, "PerioRecessionInsteadOfGM"),
    hasDefault: prefOf(Prefs, "PerioDefaultProbeDepths").length === 192,
    savesWhileTyping: seconds !== 0,
    numbering: numberings[Number(prefOf(Prefs, "UseInternationalToothNumbers"))] ?? "universal",
    colors: {
      bleeding: color("bleeding"),
      suppuration: color("suppuration"),
      plaque: color("plaque"),
      calculus: color("calculus"),
    },
    graphical: {
      // The old window takes black where nothing is set.
      bleeding: color("bleeding") ?? "#000000",
      suppuration: color("suppuration") ?? "#000000",
      probing: own("PerioColorProbing"),
      probingRed: own("PerioColorProbingRed"),
      margin: own("PerioColorGM"),
      cal: own("PerioColorCAL"),
      mgj: own("PerioColorMGJ"),
      furcation: own("PerioColorFurcations"),
      furcationRed: own("PerioColorFurcationsRed"),
    },
    provider: (ProvNum) => Providers.find((one) => one.ProvNum === ProvNum)?.Abbr ?? "",
    providersFor: (ProvNum) =>
      Providers.filter((one) => !one.IsHidden || one.ProvNum === ProvNum).map((one) => ({
        ProvNum: one.ProvNum,
        name: name(one),
      })),
    sequence: chosen("PerioAutoAdvanceFacialsFirst") ? "FacialsFirst" : "MaxFirst",
    previous: { exams: !chosen("PerioCurrentExamOnly"), probing: !chosen("PerioShowCurrentProbingOnly") },
  };
}

type Own = Operations["setUserOdPrefs"]["Body"]["Items"][number];
/** What a person chose, as it is kept for them, in both programs. */
export const ownSequence = (sequence: Sequence): Own[] => [
  { FkeyType: "PerioAutoAdvanceFacialsFirst", ValueString: sequence === "FacialsFirst" ? "1" : "0" },
];
export const ownPrevious = ({ exams, probing }: Previous): Own[] => [
  { FkeyType: "PerioCurrentExamOnly", ValueString: exams ? "0" : "1" },
  { FkeyType: "PerioShowCurrentProbingOnly", ValueString: probing ? "0" : "1" },
];
