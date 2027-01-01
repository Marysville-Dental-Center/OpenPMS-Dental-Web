// SPDX-License-Identifier: AGPL-3.0-or-later
// Race and ethnicity: a short list, or the whole one of the CDC where the practice reports to it. Both are codes in one list of the patient.
import { useMemo } from "react";
import { useApi } from "../../../app/data";
import { PickField, PickManyField } from "../../../ui/PickField";
import { type Form, tiesOf } from "./form";
import { isOn } from "./lists";
import { declinedEthnicity, declinedRace, shortEthnicities, shortRaces, toggleRace } from "./typing";

interface Code {
  value: string;
  text: string;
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
  return isOn(form.lists, "ShowFeatureEhr") ? <AllRaces form={form} /> : <ShortRaces form={form} />;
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
  const { now, answer, change } = form;
  const ties = tiesOf(form, "Races");
  const list = useApi("listCdcrecs", { Query: { Limit: 1000 } }, { old: { types: ["codesystem.*"] } });
  const codes = list.data?.data.Items ?? answer.RaceNames;
  const all = useMemo(() => {
    const branch = (letter: string, declined: string): readonly Code[] => [
      ...codes
        .filter(({ HeirarchicalCode: place = "" }) => place.startsWith(letter) && place !== letter)
        .toSorted((one, other) => ((one.HeirarchicalCode ?? "") < (other.HeirarchicalCode ?? "") ? -1 : 1))
        .map(({ CdcrecCode = "", Description = "" }) => ({ value: CdcrecCode, text: Description })),
      { value: declined, text: "DECLINED TO SPECIFY" },
    ];
    return { races: branch("R", declinedRace), ethnicities: branch("E", declinedEthnicity) };
  }, [codes]);
  const { own, rest } = divide(now.Races, all.ethnicities);
  const unknown = rest
    .filter((code) => !all.races.some((one) => one.value === code))
    .map((code) => ({ value: code, text: code }));
  const hint = list.isError ? "The whole list cannot be read now." : ties.hint;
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
