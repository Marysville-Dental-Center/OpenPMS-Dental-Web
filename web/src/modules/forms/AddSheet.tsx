// SPDX-License-Identifier: AGPL-3.0-or-later
// Chooses sheets for the patient: one to fill here, or several for the kiosk. A sheet with a table of procedures asks for them first, and one
// that names an appointment asks for which, where there are several.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { type Lists, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { CheckField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { dollars } from "../../ui/money";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Forms.module.css";
import { later } from "./later";
import { type Choice, fillOf, forKiosk, type Layout, layoutLists, layoutsToAdd, newSheetAddress } from "./layouts";
import { listOf } from "./reading";
import {
  type Appointment,
  appointmentText,
  numberingOf,
  type Procedure,
  procedureStatus,
  surfaceOf,
  toothOf,
} from "./records";

/** With more than so many there is a search. */
const many = 8;
type Way = "fill" | "kiosk";
type Choices = ReadonlyMap<string, Choice>;
/** What is being asked, for which sheet, and what was chosen so far. */
interface Step {
  way: Way;
  layout: Layout;
  what: "procedures" | "appointment";
  choices: Choices;
  records: Records;
}
const noRecords: Records = { procedures: [], appointments: [] };

/** What has still to be chosen: of the first sheet that needs something. */
function missingIn(layouts: readonly Layout[], choices: Choices, { appointments }: Records) {
  for (const layout of layouts) {
    const choice = choices.get(layout.key) ?? {};
    if (layout.asksProcedures && choice.ProcNums === undefined) return { layout, what: "procedures" as const };
    if (layout.namesAppointment && appointments.length > 1 && choice.AptNum === undefined)
      return { layout, what: "appointment" as const };
  }
  return null;
}

/** With one appointment there is nothing to choose. */
const choiceOf = ({ key }: Layout, choices: Choices, { appointments }: Records): Choice => ({
  ...(appointments.length === 1 && { AptNum: appointments[0]?.AptNum }),
  ...choices.get(key),
});
interface Records {
  procedures: readonly Procedure[];
  appointments: readonly Appointment[];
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
  const [message, setMessage] = useState<{ text: string; isOpen: boolean } | null>(null);
  const { save, isSaving } = useSave("createSheets", { hasOwnRule: true });
  /** As it was sent while nobody knows what became of it: the same again goes only once. */
  const sent = useRef<NewSheets | null>(null);

  const picked = (layouts ?? []).filter(({ key }) => chosen.has(key));

  const isOpen = message?.isOpen ?? false;
  const isBusy = isReading || isFilling || isSaving;

  const send = async (body: NewSheets) => {
    sent.current = body;
    const answer = await save({ Body: body }, { screens: [listOf(PatNum)] });
    if (answer.ok) {
      const count = answer.data.SheetNums.length;
      tell({ kind: "done", text: count === 1 ? "1 form is in the kiosk" : `${count} forms are in the kiosk` });
      onClose();
      return;
    }
    const isOpen = isInDoubt(answer.error);
    if (!isOpen) sent.current = null;
    const { title, text } = troubleOf(answer.error);
    setMessage({
      isOpen,
      text: isOpen
        ? "The server hasn't answered. The forms may be in the kiosk already: Retry finds out."
        : `${title}. ${text}`,
    });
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
      setMessage({ text: `The form can't be filled now. ${title}. ${text}`, isOpen: false });
    } finally {
      setFilling(false);
    }
  };
  const goOn = (way: Way, choices: Choices, records: Records) => {
    const missing = missingIn(picked, choices, records);
    setStep(missing && { ...missing, way, choices, records });
    const [only] = picked;
    if (missing) return;
    if (way === "kiosk") void toKiosk(choices, records);
    else if (only) {
      history.push(newSheetAddress(only, PatNum, choiceOf(only, choices, records)));
      onClose();
    }
  };
  const start = async (way: Way) => {
    if (isBusy || isOpen) return;
    setMessage(null);
    if (!picked.some((layout) => layout.asksProcedures || layout.namesAppointment)) {
      goOn(way, new Map(), noRecords);
      return;
    }
    setReading(true);
    try {
      const { data } = await ask("getRecordsForSheet", { Path: { PatNum } });
      goOn(way, new Map(), { procedures: data.Procedures ?? [], appointments: data.Appointments ?? [] });
    } catch (error) {
      const { title, text } = troubleOf(error);
      setMessage({ text: `What the form asks for couldn't be read. ${title}. ${text}`, isOpen: false });
    } finally {
      setReading(false);
    }
  };

  if (step && lists) {
    const { layout, way, choices, records } = step;
    const take = (choice: Choice) =>
      goOn(way, new Map(choices).set(layout.key, { ...choices.get(layout.key), ...choice }), records);
    const back = () => setStep(null);
    return step.what === "procedures" ? (
      <ChooseProcedures
        key={layout.key}
        layout={layout}
        procedures={records.procedures}
        lists={lists}
        onTake={(ProcNums) => take({ ProcNums })}
        onClose={back}
      />
    ) : (
      <Panel
        key={`appointment ${layout.key}`}
        title="Appointment for the sheet"
        about={layout.name}
        onClose={back}
        buttons={<Button onPress={() => take({ AptNum: 0 })}>Without an appointment</Button>}
      >
        <p className={styles.quiet}>The sheet names an appointment. Choose which.</p>
        <ul className={styles.names} aria-label="Appointments">
          {records.appointments.map((one) => (
            <li key={one.AptNum}>
              <Button onPress={() => take({ AptNum: one.AptNum })}>{appointmentText(one)}</Button>
            </li>
          ))}
        </ul>
      </Panel>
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
          {fits.map(({ key, name }) => (
            <CheckField
              key={key}
              label={name}
              checked={chosen.has(key)}
              readOnly={isBusy || isOpen}
              onChange={(isOn) => {
                const now = new Set(chosen);
                if (isOn) now.add(key);
                else now.delete(key);
                setChosen(now);
              }}
            />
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
      message={
        message ? (
          <Bar
            kind="danger"
            actions={
              isOpen && (
                <Button busy={isBusy} onPress={() => sent.current && void send(sent.current)}>
                  Retry
                </Button>
              )
            }
          >
            {message.text}
          </Bar>
        ) : undefined
      }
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

function ChooseProcedures({
  layout,
  procedures,
  lists,
  onTake,
  onClose,
}: {
  layout: Layout;
  procedures: readonly Procedure[];
  lists: Lists<"Prefs" | "ProcedureCodes">;
  onTake: (ProcNums: readonly number[]) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<Key>>(new Set());
  const columns = useMemo((): readonly Column<Procedure>[] => {
    const numbering = numberingOf(lists.Prefs);
    const codes = new Map(lists.ProcedureCodes.map((code) => [code.CodeNum, code]));
    return [
      { id: "date", head: "Date", width: 92, text: (row) => shortDate(row.ProcDate), sortBy: (row) => row.ProcDate },
      { id: "tooth", head: "Th", width: 40, text: (row) => toothOf(row, numbering) },
      { id: "surface", head: "Surf", width: 56, text: (row) => surfaceOf(row, codes) },
      { id: "description", head: "Description", width: 150, grow: 1, text: (row) => row.Description },
      { id: "status", head: "Stat", width: 50, text: procedureStatus },
      {
        id: "amount",
        head: "Amount",
        width: 90,
        align: "right",
        text: (row) => dollars(row.ProcFee),
        sortBy: (row) => row.ProcFee,
      },
      { id: "code", head: "Code", width: 70, text: (row) => row.ProcCode },
    ];
  }, [lists]);
  const count = `${chosen.size} selected`;
  return (
    <Panel
      title="Procedures for the sheet"
      about={`${layout.name} · ${count}`}
      isWide
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={chosen.size === 0 ? "Choose at least one procedure." : undefined}
            onPress={() => onTake(procedures.filter(({ ProcNum }) => chosen.has(ProcNum)).map((one) => one.ProcNum))}
          >
            OK
          </Button>
          <Button onPress={() => onTake([])}>Without procedures</Button>
        </>
      }
    >
      <p className={styles.quiet}>Select one or more procedures to display on the selected sheet.</p>
      <div className={styles.list}>
        <Grid
          label="Procedures of the patient"
          rows={procedures}
          columns={columns}
          rowKey={procedureKey}
          selection="many"
          hasChecks
          selected={chosen}
          onSelect={setChosen}
          startsAtEnd
          empty="This patient has no procedures."
        />
      </div>
    </Panel>
  );
}
const procedureKey = ({ ProcNum }: Procedure) => ProcNum;
