// SPDX-License-Identifier: AGPL-3.0-or-later
// For Add Procs: the quick buttons, and what a made-up server makes of what was picked. Simpler than the API: one code for each.
export const quickButtons = [
  ["Sample filling", "EX001", ""],
  ["Sample crown", "EX002", ""],
  ["Sample build-up", "EX003", ""],
  ["Cleaning", "", "", true],
  ["Sample cleaning", "EX004", ""],
  ["Filling MOD", "EX010", "MOD"],
  ["Sample splint", "EX008", "U"],
].map(([Description, CodeValue, Surf, IsLabel = false], at) => ({
  ProcButtonQuickNum: 91 + at,
  Description,
  CodeValue,
  Surf,
  IsLabel,
  YPos: at,
  ItemOrder: 0,
}));

const teethOf = (TreatArea) => TreatArea === "Surf" || TreatArea === "Tooth";

export const entriesOf = (picks, codes) =>
  picks.flatMap((pick, Pick) => {
    const quick = quickButtons.find((one) => one.ProcButtonQuickNum === pick.ProcButtonQuickNum);
    const code = codes.find((one) => (quick ? one.ProcCode === quick.CodeValue : one.CodeNum === pick.CodeNum));
    const { CodeNum, TreatArea } = code;
    const Surf = TreatArea === "Surf" ? (pick.Surfaces ?? quick?.Surf ?? "") : (pick.Area ?? "");
    const teeth = teethOf(TreatArea) && pick.TeethSelected?.length ? pick.TeethSelected : [""];
    return teeth.map((ToothNum) => ({
      ...{ Pick, CodeNum, ToothNum, ToothRange: "", Surf },
      IsLingualClassV: Boolean(pick.IsLingualClassV),
    }));
  });

const kinds = { Surf: "Surfaces", Quad: "Quadrant", Arch: "Arch", Sextant: "Sextant" };
export function lackingOf({ CodeNum, ToothNum, Surf }, Entry, codes) {
  const { TreatArea } = codes.find((one) => one.CodeNum === CodeNum);
  const lacks = (Member, Kind) => ({ Entry, Member, Kind, Choices: null, Suggested: null });
  return [
    ...(teethOf(TreatArea) && !ToothNum ? [lacks("ToothNum", "Tooth")] : []),
    ...(kinds[TreatArea] && !Surf ? [lacks("Surf", kinds[TreatArea])] : []),
  ];
}
