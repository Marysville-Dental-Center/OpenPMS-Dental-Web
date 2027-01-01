// SPDX-License-Identifier: AGPL-3.0-or-later
// Race and ethnicity: the whole list of the CDC, or a short one where the practice uses the EHR. Both are codes in one list of the patient.
import { useMemo } from "react";
import { PickField, PickManyField } from "../../../ui/PickField";
import { type Form, tiesOf } from "./form";
import { usesAllRaces } from "./lists";
import { declinedEthnicity, declinedRace, severalRaces, shortEthnicities, shortRaces, toggleRace } from "./typing";

interface Code {
  value: string;
  text: string;
  about?: string;
}
const short = (all: readonly { code: string; text: string }[]): readonly Code[] =>
  all.map(({ code, text }) => ({ value: code, text }));
const races = short(shortRaces);
const ethnicities = short(shortEthnicities);

/** The codes that are in neither list keep their place in the list of the races. */
function divide(chosen: readonly string[], of: readonly Code[]) {
  const isOf = new Set(of.map((one) => one.value));
  return { own: chosen.filter((one) => isOf.has(one)), rest: chosen.filter((one) => !isOf.has(one)) };
}

export function Races({ form }: { form: Form }) {
  return usesAllRaces(form.lists) ? <AllRaces form={form} /> : <ShortRaces form={form} />;
}

function ShortRaces({ form }: { form: Form }) {
  const { now, answer, change } = form;
  const ties = tiesOf(form, "Races");
  const { own, rest } = divide(now.Races, ethnicities);
  // One that the short list doesn't have is still the patient's.
  const others = rest
    .filter((code) => !races.some((one) => one.value === code))
    .map((code) => ({
      value: code,
      text: answer.RaceNames.find((one) => one.CdcrecCode === code)?.Description ?? code,
    }));
  const choose = (next: ReadonlySet<string>) => {
    const changed = [...rest.filter((code) => !next.has(code)), ...[...next].filter((code) => !rest.includes(code))];
    change({ Races: [...changed.reduce<readonly string[]>(toggleRace, rest), ...own] });
  };
  return (
    <>
      <PickManyField
        label="Race"
        things="races"
        none="None"
        choices={[...races, ...others]}
        values={new Set(rest)}
        onChange={choose}
        {...ties}
      />
      <PickField
        label="Ethnicity"
        none="None"
        canBeNone
        choices={ethnicities}
        value={own[0] ?? null}
        onChange={(code) => change({ Races: [...rest, ...(code === null ? [] : [code])] })}
      />
    </>
  );
}

function AllRaces({ form }: { form: Form }) {
  const { now, answer, change, raceCodes } = form;
  const ties = tiesOf(form, "Races");
  const codes = raceCodes.rows.length > 0 ? raceCodes.rows : answer.RaceNames;
  const all = useMemo(() => {
    const names = new Map(codes.map((one) => [one.HeirarchicalCode, one.Description]));
    /** What it stands below in the tree, from the next one up: "R1.01.002" below "R1.01" below "R1". */
    const above = (place: string): readonly string[] => {
      const up = place.slice(0, place.lastIndexOf("."));
      return place.includes(".") ? [names.get(up) ?? "", ...above(up)] : [];
    };
    const branch = (letter: string, declined: string): readonly Code[] => [
      ...codes
        .filter(({ HeirarchicalCode: place = "" }) => place.startsWith(letter) && place !== letter)
        .toSorted((one, other) => ((one.HeirarchicalCode ?? "") < (other.HeirarchicalCode ?? "") ? -1 : 1))
        .map(({ CdcrecCode = "", Description = "", HeirarchicalCode = "" }) => ({
          value: CdcrecCode,
          text: Description,
          about: [CdcrecCode, ...above(HeirarchicalCode)].filter(Boolean).join(", "),
        })),
      { value: declined, text: "DECLINED TO SPECIFY" },
    ];
    return { races: branch("R", declinedRace), ethnicities: branch("E", declinedEthnicity) };
  }, [codes]);
  const { own, rest } = divide(now.Races, all.ethnicities);
  const unknown = rest
    .filter((code) => !all.races.some((one) => one.value === code))
    .map((code) => ({ value: code, text: code === severalRaces ? "MULTIRACIAL" : code }));
  const hasBoth = ["R", "E"].every((letter) => raceCodes.rows.some((one) => one.HeirarchicalCode?.startsWith(letter)));
  const hint =
    raceCodes.state === "unread"
      ? "The whole list cannot be read now."
      : raceCodes.state === "there" && !hasBoth
        ? "CDCREC race and ethnicity codes have not been loaded into the database."
        : ties.hint;
  return (
    <>
      <PickManyField
        label="Race"
        things="races"
        none="None"
        choices={[...all.races, ...unknown]}
        values={new Set(rest)}
        onChange={(next) => change({ Races: [...next, ...own] })}
        {...ties}
        hint={hint}
      />
      <PickManyField
        label="Ethnicity"
        things="ethnicities"
        none="None"
        choices={all.ethnicities}
        values={new Set(own)}
        onChange={(next) => change({ Races: [...rest, ...next] })}
      />
    </>
  );
}
