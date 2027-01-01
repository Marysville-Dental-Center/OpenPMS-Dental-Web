// SPDX-License-Identifier: AGPL-3.0-or-later
// Chooses sheets for the patient: one to fill here, or several for the kiosk. A sheet with a table of procedures asks for them first, and one
// that names an appointment asks for which, where there are several.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { CheckField, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import { Asked, type Choices, choiceOf, type Missing, missingIn, noRecords, type Records, readRecords } from "./Asked";
import styles from "./Forms.module.css";
import { later } from "./later";
import { fillOf, forKiosk, type Layout, layoutLists, layoutsToAdd, newSheetAddress } from "./layouts";
import { listOf } from "./reading";

/** With more than so many there is a search. */
const many = 8;
type Way = "fill" | "kiosk";
/** What is being asked, for which sheet, and what was chosen so far. */
interface Step extends Missing {
  way: Way;
  choices: Choices;
  records: Records;
}

type NewSheets = Operations["createSheets"]["Body"];

export function AddSheet({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { history } = useRouter();
  const tell = useTell();
  const { lists, error, refetch } = useLists(...layoutLists, "ProcedureCodes");
  const layouts = useMemo(() => lists && layoutsToAdd(lists), [lists]);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [step, setStep] = useState<Step | null>(null);
  const [isReading, setReading] = useState(false);
  const [isFilling, setFilling] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { save, isSaving } = useSave("createSheets", {
    record: "the forms",
    words: { done: "in the kiosk", again: "Send again" },
  });

  const picked = (layouts ?? []).filter(({ key }) => chosen.has(key));

  const isBusy = isReading || isFilling || isSaving;

  const send = async (body: NewSheets) => {
    const answer = await save({ Body: body }, { screens: [listOf(PatNum)] });
    if (answer.ok) {
      const count = answer.data.SheetNums.length;
      tell({ kind: "done", text: count === 1 ? "1 form is in the kiosk" : `${count} forms are in the kiosk` });
      onClose();
      return;
    }
    const { title, text } = troubleOf(answer.error);
    setMessage(`${title}. ${text}`);
  };
  const toKiosk = async (choices: Choices, records: Records) => {
    setFilling(true);
    try {
      const filled = await Promise.all(
        picked.map((layout) => ask("fillSheet", { Body: fillOf(layout, PatNum, choiceOf(layout, choices, records)) })),
      );
      await send({ Sheets: filled.map(({ data }) => forKiosk(data)) });
    } catch (error) {
      const { title, text } = troubleOf(error);
      setMessage(`The form can't be filled now. ${title}. ${text}`);
    } finally {
      setFilling(false);
    }
  };
  /** `of`: what is ticked, or the one that was pressed twice. */
  const goOn = (way: Way, choices: Choices, records: Records, of = picked) => {
    const missing = missingIn(of, choices, records);
    setStep(missing && { ...missing, way, choices, records });
    const [only] = of;
    if (missing) return;
    if (way === "kiosk") void toKiosk(choices, records);
    else if (only) {
      history.push(newSheetAddress(only, PatNum, choiceOf(only, choices, records)));
      onClose();
    }
  };
  const start = async (way: Way, of = picked) => {
    if (isBusy) return;
    setMessage(null);
    if (!of.some((layout) => layout.asksProcedures || layout.namesAppointment)) {
      goOn(way, new Map(), noRecords, of);
      return;
    }
    setReading(true);
    try {
      goOn(way, new Map(), await readRecords(PatNum), of);
    } catch (error) {
      const { title, text } = troubleOf(error);
      setMessage(`What the form asks for couldn't be read. ${title}. ${text}`);
    } finally {
      setReading(false);
    }
  };
  /** A double click fills that one here, as in the window. With others ticked it isn't clear what is meant: they stay as they are. */
  const fillAtOnce = (layout: Layout) => {
    if (isBusy || later("form-fill") || picked.some(({ key }) => key !== layout.key)) return;
    setChosen(new Set([layout.key]));
    void start("fill", [layout]);
  };

  if (step && lists) {
    const { layout, way, choices, records } = step;
    return (
      <Asked
        key={`${layout.key} ${step.what}`}
        {...{ layout, what: step.what, records, lists }}
        onTake={(choice) =>
          goOn(way, new Map(choices).set(layout.key, { ...choices.get(layout.key), ...choice }), records)
        }
        onClose={() => setStep(null)}
      />
    );
  }

  const wanted = search.trim().toLowerCase();
  const nothing = chosen.size === 0 ? "Choose at least one form first." : undefined;
  let body: ReactNode = <Loading />;
  if (error) {
    const { title, text, request } = troubleOf(error);
    body = (
      <Failed title={title} request={request} onRetry={refetch}>
        <p>{text}</p>
      </Failed>
    );
  } else if (layouts) {
    const fits = layouts.filter(({ name }) => name.toLowerCase().includes(wanted));
    body = (
      <div className={styles.fields}>
        {layouts.length > many && <TextField label="Search" value={search} onChange={setSearch} />}
        <fieldset className={styles.choices}>
          <legend className="only-read">Forms</legend>
          {fits.map((layout) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: a shorter way with the mouse; with the keyboard it is the button
            <div key={layout.key} onDoubleClick={() => fillAtOnce(layout)}>
              <CheckField
                label={layout.name}
                checked={chosen.has(layout.key)}
                readOnly={isBusy}
                onChange={(isOn) => {
                  const now = new Set(chosen);
                  if (isOn) now.add(layout.key);
                  else now.delete(layout.key);
                  setChosen(now);
                }}
              />
            </div>
          ))}
        </fieldset>
        {fits.length === 0 && <Nothing>No form has this in its name.</Nothing>}
      </div>
    );
  }
  return (
    <Panel
      title="Add Sheet"
      onClose={onClose}
      message={message ? <Bar kind="danger">{message}</Bar> : undefined}
      buttons={
        <>
          <Button
            kind="primary"
            why={
              later("form-fill") ??
              nothing ??
              (chosen.size > 1 ? "One at a time is filled here. Several go to the kiosk." : undefined)
            }
            busy={isReading}
            onPress={() => void start("fill")}
          >
            Fill here
          </Button>
          <Button why={nothing} busy={isFilling || isSaving} onPress={() => void start("kiosk")}>
            To Kiosk
          </Button>
        </>
      }
    >
      {body}
    </Panel>
  );
}
