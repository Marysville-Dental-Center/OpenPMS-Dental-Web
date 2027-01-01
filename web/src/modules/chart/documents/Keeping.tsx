// SPDX-License-Identifier: AGPL-3.0-or-later
// "Use This Next Time": the aftercare as the practice's own, for the procedures that one ticks, and "Stop Using This".
import { useState } from "react";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField } from "../../../ui/Field";
import type { Lists } from "../lists";
import { type OwnText, keyOf as settingOf, settingValue, whyNotKeepFor } from "./aftercare";
import styles from "./Document.module.css";
import type { Code } from "./sources";
import { wordsOf } from "./words";

/** For which procedures the aftercare is kept as the practice's own, or that it isn't used any more. */
export function Keeping({
  isStopping,
  own,
  codes,
  text,
  why,
  lists,
  onDone,
}: {
  isStopping: boolean;
  own: readonly OwnText[];
  codes: readonly Code[];
  text: string;
  why: string | undefined;
  lists: Lists;
  onDone: (text?: string) => void;
}) {
  const { save, isSaving } = useSave("savePreferences");
  const [chosen, setChosen] = useState<readonly number[]>(() => codes.map((one) => one.CodeNum));
  const [trouble, setTrouble] = useState<string | null>(null);
  const keep: OwnText = { CodeNums: chosen, Text: text };
  const whyNot = isStopping ? undefined : (why ?? whyNotKeepFor(keep));
  const write = async () => {
    const numbers = isStopping ? [...new Set(own.flatMap((one) => one.CodeNums))] : chosen;
    const ProgramSettings = numbers.map((CodeNum) => {
      const SettingKey = settingOf(CodeNum);
      return {
        SettingKey,
        SettingValue: isStopping ? "" : settingValue(keep),
        ValueOld: lists.setting(SettingKey) ?? null,
      };
    });
    const saved = await save({ Body: { ProgramSettings } });
    if (!saved.ok) return setTrouble(`The text could not be kept. ${wordsOf(saved.error)}`);
    onDone(
      isStopping
        ? "The practice's text is no longer used for these procedures."
        : "Kept. It is used word for word the next time these procedures are completed.",
    );
  };
  return (
    <div className={styles.doing}>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <fieldset className={styles.codes}>
        <legend>{isStopping ? "It is no longer used for any procedure that it was kept for." : "Keep it for"}</legend>
        {!isStopping &&
          codes.map(({ CodeNum, ProcCode, Descript }) => (
            <CheckField
              key={CodeNum}
              label={`${ProcCode} ${Descript}`}
              checked={chosen.includes(CodeNum)}
              onChange={(is) => setChosen(is ? [...chosen, CodeNum] : chosen.filter((one) => one !== CodeNum))}
            />
          ))}
      </fieldset>
      {whyNot && <p>{whyNot}</p>}
      <Button kind="primary" busy={isSaving} {...(whyNot && { why: whyNot })} onPress={() => void write()}>
        {isStopping ? "Stop Using This" : "Keep"}
      </Button>
      <Button onPress={() => onDone()}>Not Now</Button>
    </div>
  );
}
