// SPDX-License-Identifier: AGPL-3.0-or-later
// The blockouts of a day or a week, copied to other days (FormBlockoutCutCopyPaste.cs). It stands beside the book while one goes to the day.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { dayWords, shortDate, useToday, weekday } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { screensOf } from "../saved";
import styles from "./Blockouts.module.css";
import { keep, lastDay, mondayOf, useCopied, weekFrom, whyNone, whyNotPaste } from "./rules";
import type { Clearing } from "./useBlockouts";

const most = 1250;
const isDay = (text: string | undefined): text is string => /^\d{4}-\d\d-\d\d$/.test(text ?? "");

export function CopyPanel({ view: first, clearing }: { view: number; clearing: Clearing }) {
  const memory = useQueryClient();
  const today = useToday();
  const tell = useTell();
  const [address] = useAddress();
  const { close } = useSidePanel();
  const { missing } = useRights();
  const copying = useSave("copyBlockouts");
  const day = isDay(address.date) ? address.date : today;
  const view = /^\d+$/.test(address.view ?? "") ? Number(address.view) : first;
  const copied = useCopied().days;
  // What was copied in another view is in other operatories.
  const days = copied?.view === view ? copied : null;
  const [hasWeekend, setWeekend] = useState(weekday(day) === 0 || weekday(day) === 6);
  const [isReplacing, setReplacing] = useState(false);
  const [typed, setTyped] = useState("1");
  const [trouble, setTrouble] = useState("");
  const times = /^\d{1,4}$/.test(typed.trim()) ? Number(typed) : 0;
  const isRight = times >= 1 && times <= most;
  const isWeek = days !== null && days.from !== days.to;
  const adding = whyNone("add", missing);
  const replacing = whyNone("delete", missing);
  const mayReplace = !replacing.needs && !replacing.why;

  const copy = (next: { from: string; to: string }) => {
    keep({ days: { ...next, view } });
    setTrouble("");
  };
  const paste = async (Repeat: number) => {
    if (!days) return;
    setTrouble("");
    const saved = await copying.save(
      {
        Body: {
          ApptViewNum: view,
          DateStart: days.from,
          DateEnd: days.to,
          DateTo: day,
          Repeat,
          IncludeWeekends: hasWeekend,
          ReplaceExisting: isReplacing,
        },
      },
      { screens: screensOf(memory) },
    );
    if (!saved.ok) {
      setTrouble(wordsFor(saved.error));
      return;
    }
    const last = lastDay(days, day, Repeat, hasWeekend);
    tell({
      kind: "done",
      text: `The blockouts are copied ${Repeat === 1 && !isWeek ? `to ${dayWords(day, today)}` : `up to ${dayWords(last, today)}`}`,
    });
  };
  const blockedFor = (count: number) => {
    if (adding.needs || adding.why) return adding;
    const why = whyNotPaste(days, day, count, hasWeekend);
    return why ? { why } : {};
  };
  return (
    <Panel
      title="Blockout Cut-Copy-Paste"
      isNarrow
      message={trouble ? <Bar kind="danger">{trouble}</Bar> : undefined}
      onClose={close}
    >
      <Section title="Copy">
        <p className={styles.quiet}>Only the operatories that this view shows</p>
        <div className={styles.row}>
          <Button onPress={() => copy({ from: day, to: day })} {...adding}>
            Copy Day
          </Button>
          <Button onPress={() => copy(weekFrom(day, hasWeekend))} {...adding}>
            Copy Week
          </Button>
        </div>
        <div className={styles.clipboard} role="status">
          <span>Clipboard Contents</span>
          <b>{days ? [...new Set([days.from, days.to])].map((one) => shortDate(one)).join(" - ") : "Nothing"}</b>
          {days && <span>{isWeek ? "One week" : "One day"}</span>}
        </div>
      </Section>
      <Section title="Paste">
        <p className={styles.quiet}>
          {isWeek
            ? `Into the week from ${shortDate(mondayOf(day))}, which the book shows`
            : `Into ${shortDate(day)}, which the book shows`}
        </p>
        <CheckField
          label="Replace Existing"
          checked={isReplacing && mayReplace}
          readOnly={!mayReplace}
          onChange={setReplacing}
        />
        <CheckField label="Include Weekends" checked={hasWeekend} onChange={setWeekend} />
        <div className={styles.row}>
          <Button kind="primary" busy={copying.isSaving} onPress={() => void paste(1)} {...blockedFor(1)}>
            Paste
          </Button>
          <span className={styles.quiet}>once, or</span>
        </div>
        <div className={styles.row}>
          <Button
            busy={copying.isSaving}
            onPress={() => void paste(times)}
            {...(isRight ? blockedFor(times) : { why: "Please fix number box first." })}
          >
            Repeat
          </Button>
          <TextField
            label="Times"
            value={typed}
            fault={isRight ? null : `1 to ${most}`}
            inputMode="numeric"
            onChange={setTyped}
          />
          {days && isRight && (
            <span className={styles.quiet}>{`to ${shortDate(lastDay(days, day, times, hasWeekend))}`}</span>
          )}
        </div>
      </Section>
      <Section title="Clear">
        <p className={styles.quiet}>This may take blockouts that this view does not show. It asks first.</p>
        <div className={styles.row}>
          <Button onPress={() => void clearing.ofDay(day)} {...whyNone("delete", missing)}>
            Clear Day
          </Button>
        </div>
      </Section>
    </Panel>
  );
}
