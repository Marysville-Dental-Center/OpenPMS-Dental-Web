// SPDX-License-Identifier: AGPL-3.0-or-later
// ERAs Automatically Processed: what the server has posted by itself, for somebody to look at and acknowledge.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, useState } from "react";
import { api } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { isPrefOn } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { addDays, shortDate, useToday } from "../../ui/dates";
import { CheckField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MarkedBar } from "../../ui/MarkedBar";
import { PickManyField } from "../../ui/PickField";
import styles from "./ClaimsList.module.css";
import { EraClaims } from "./EraClaims";
import { ListReport, sheetOf, useOpened } from "./ListReport";
import type { Names } from "./names";
import { PeriodRow } from "./PeriodRow";
import { rangeIn } from "./period";

type Era = Schemas["EraAutoProcessedReport"]["Items"][number];
type Posted = Exclude<Schemas["X835AutoProcessed"], "None">;

const title = "ERAs Automatically Processed";
const posted: readonly { value: Posted; text: string }[] = [
  { value: "SemiAutoIncomplete", text: "Semi-automatic Incomplete" },
  { value: "SemiAutoComplete", text: "Semi-automatic Complete" },
  { value: "FullAutoIncomplete", text: "Fully-automatic Incomplete" },
  { value: "FullAutoComplete", text: "Fully-automatic Complete" },
];
const statuses: Partial<Record<Schemas["X835Status"], string>> = {
  FinalizedSomeDetached: "Finalized*",
  FinalizedAllDetached: "Finalized*",
};

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** In cents, so that a difference of nothing is nothing. */
const less = (one: number, other: number): number => (Math.round(one * 100) - Math.round(other * 100)) / 100;

function clinicText({ ClinicNums }: Era, names: Names): string {
  const [first, ...others] = ClinicNums;
  if (first === undefined) return "";
  return others.length > 0 ? "(Multiple)" : first === 0 ? "Unassigned" : names.clinic(first);
}

function columnsOf(names: Names, hasClinics: boolean): readonly Column<Era>[] {
  const showsStatus = isPrefOn(names.lists.Prefs, "EraShowStatusAndClinic");
  const amount = (id: string, head: string, of: (era: Era) => number | undefined): Column<Era> => ({
    id,
    head,
    width: 78,
    align: "right",
    text: (era) => {
      const value = of(era);
      return value === undefined ? "" : money.format(value);
    },
    sortBy: (era) => of(era) ?? 0,
  });
  return [
    { id: "patient", head: "Patient Name", width: 130, grow: 2, text: ({ PatientName }) => PatientName ?? "" },
    { id: "carrier", head: "Carrier Name", width: 130, grow: 2, text: ({ PayerName }) => PayerName ?? "" },
    ...(showsStatus
      ? [
          {
            id: "status",
            head: "Status",
            width: 96,
            text: ({ Status = "None" }: Era) =>
              statuses[Status] ?? (Status === "NotFinalized" ? "Not Finalized" : Status),
          },
        ]
      : []),
    {
      id: "date",
      head: "Date",
      width: 92,
      text: ({ DateTimeTrans }) => shortDate(DateTimeTrans.slice(0, 10)),
      sortBy: ({ DateTimeTrans }) => DateTimeTrans,
    },
    ...(showsStatus && hasClinics
      ? [{ id: "clinic", head: "Clinic", width: 90, text: (era: Era) => clinicText(era, names) }]
      : []),
    // One whose amount can't be read has none, and not 0.
    amount("eraPaid", "EraPaid", (era) => (era.UnknownAmounts.includes("InsPaid") ? undefined : era.InsPaid)),
    amount("insEst", "InsEst", ({ Sums }) => Sums.InsPayEst),
    amount("insPaid", "InsPaid", ({ Sums }) => Sums.InsPayAmt),
    amount("insVar", "InsVar", ({ Sums }) => less(Sums.InsPayEst, Sums.InsPayAmt)),
    amount("writeOffEst", "W/O Est", ({ Sums }) => Sums.WriteOffEst),
    amount("writeOff", "Write-off", ({ Sums }) => Sums.WriteOff),
    amount("writeOffVar", "W/O Var", ({ Sums }) => less(Sums.WriteOffEst, Sums.WriteOff)),
  ];
}

export function ErasReport({ names }: { names: Names }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  // What may be a name stays here and isn't in the address.
  const [carrier, setCarrier] = useState("");
  const [trace, setTrace] = useState("");
  const range = rangeIn(address) ?? { from: addDays(today, -7), to: today };
  const chosen = posted.filter(({ value }) => address.posted?.split(",").includes(value)).map(({ value }) => value);
  const hasClinics = !isPrefOn(names.lists.Prefs, "EasyNoClinics");
  // As in the window only where the list shows the clinics.
  const asksForClinics = hasClinics && isPrefOn(names.lists.Prefs, "EraShowStatusAndClinic");
  const clinics = asksForClinics
    ? names.clinics.filter(({ number }) => address.clinics?.split(",").includes(String(number)))
    : [];
  const isOn = (name: string, usual: boolean) => (address[name] === undefined ? usual : address[name] === "1");
  const [acknowledged, preauths, zeros] = [isOn("acknowledged", false), isOn("preauths", true), isOn("zeros", true)];
  const change = (next: Record<string, string | undefined>) => setAddress(next, { replace: true });
  const opened = useOpened(() =>
    api("getEraAutoProcessedReport", { Query: { DateFrom: today, DateTo: today, Opened: true } }),
  );
  const answer = useApi(
    "getEraAutoProcessedReport",
    {
      Query: {
        DateFrom: range.from,
        DateTo: range.to,
        ...(carrier && { CarrierName: carrier }),
        ...(trace && { TransRefNum: trace }),
        ...(chosen.length > 0 && { AutoProcessed: chosen }),
        ...(clinics.length > 0 && { ClinicNums: clinics.map(({ number }) => number) }),
        ...(acknowledged && { Acknowledged: true }),
        ...(!preauths && { Preauths: false }),
        ...(!zeros && { ZeroPayments: false }),
      },
    },
    { isOn: opened.isOpened, keepsLast: true },
  );
  const eras = answer.data?.data.Items;
  const older = answer.data?.data.ItemsNext;
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const { save, isSaving } = useSave("acknowledgeEras");
  const tell = useTell();
  const router = useRouter();

  const sheet = eras && sheetOf(title, eras, ({ EtransNum }) => EtransNum ?? 0, columnsOf(names, hasClinics));
  const selected = new Set(sheet?.lines.filter(({ key }) => marked.has(key)).map(({ key }) => key));
  const open = (key: string) => router.history.push(`/insurance/eras?era=${key}`);
  const acknowledge = async () => {
    const some = (eras ?? []).filter(({ EtransNum, IsApproved }) => selected.has(String(EtransNum)) && !IsApproved);
    if (some.length === 0) return tell({ kind: "warning", text: "All selected ERAs are already acknowledged." });
    const saved = await save({ Body: { EtransNums: some.map(({ EtransNum }) => Number(EtransNum)) } });
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      return tell({ kind: "danger", text: [title, text].filter(Boolean).join(" ") });
    }
    tell({ kind: "done", text: some.length === 1 ? "1 ERA acknowledged" : `${some.length} ERAs acknowledged` });
    setMarked(new Set());
    void answer.refetch();
  };
  return (
    <ListReport
      title={title}
      range={range}
      said={[
        ...posted.filter(({ value }) => chosen.includes(value)).map(({ text }) => text),
        ...clinics.map(({ name }) => name),
        ...(acknowledged ? ["With acknowledged ERAs"] : []),
      ]}
      names={names}
      sheet={sheet}
      isOld={answer.isPlaceholderData}
      error={opened.error ?? answer.error}
      refetch={opened.isOpened ? () => void answer.refetch() : opened.again}
      filters={
        <>
          <PeriodRow range={range} onChange={({ from, to }) => change({ from, to })} />
          <Typed label="Carrier" onDone={setCarrier} />
          <Typed label="Check# or EFT Trace#" onDone={setTrace} />
          <span className={styles.pick}>
            <PickManyField
              label="Auto Processed Result"
              labelHidden
              none="All results"
              things="results"
              values={new Set(chosen)}
              choices={posted}
              onChange={(next) => change({ posted: next.size > 0 ? [...next].join(",") : undefined })}
            />
          </span>
          {asksForClinics && (
            <span className={styles.pick}>
              <PickManyField
                label="Clinics"
                labelHidden
                none="All clinics"
                things="clinics"
                values={new Set(clinics.map(({ number }) => number))}
                choices={names.clinics.map(({ number, name }) => ({ value: number, text: name }))}
                onChange={(next) => change({ clinics: next.size > 0 ? [...next].join(",") : undefined })}
              />
            </span>
          )}
          <CheckField
            label="Show Acknowledged"
            checked={acknowledged}
            onChange={(is) => change({ acknowledged: is ? "1" : undefined })}
          />
          <CheckField
            label="Show PreAuths"
            checked={preauths}
            onChange={(is) => change({ preauths: is ? undefined : "0" })}
          />
          <CheckField
            label="Show $0 Payments"
            checked={zeros}
            onChange={(is) => change({ zeros: is ? undefined : "0" })}
          />
        </>
      }
    >
      {older && (
        <p>{`Only the newest are shown. Older ones are dated before ${shortDate(older)}: choose a shorter period.`}</p>
      )}
      {sheet && (
        <div className={styles.both}>
          <div className={styles.list}>
            <Grid
              label={title}
              rows={sheet.lines}
              columns={sheet.columns}
              rowKey={({ key }) => key}
              selection="many"
              hasChecks
              selected={selected}
              onSelect={(keys) => setMarked(new Set([...keys].map(String)))}
              onOpen={({ key }) => open(key)}
              menu={([one, ...others]) => [
                ...(one && others.length === 0
                  ? [{ text: "Open ERA", keys: "Enter", onSelect: () => open(one.key) }]
                  : []),
                { text: "Acknowledge", onSelect: () => void acknowledge() },
              ]}
              startsCompact
              empty="No ERA was processed automatically in this period."
            />
            {selected.size > 0 && (
              <MarkedBar count={selected.size} onClear={() => setMarked(new Set())}>
                <Button kind="primary" busy={isSaving} onPress={() => void acknowledge()}>
                  Acknowledge
                </Button>
              </MarkedBar>
            )}
          </div>
        </div>
      )}
      {selected.size === 1 && <EraClaims key={[...selected][0]} EtransNum={Number([...selected][0])} names={names} />}
    </ListReport>
  );
}

/** Counts with Enter, or when one leaves the field. */
function Typed({ label, onDone }: { label: string; onDone: (text: string) => void }) {
  const [text, setText] = useState("");
  const done = () => onDone(text.trim());
  return (
    <TextField
      label={label}
      labelHidden
      placeholder={label}
      letters={16}
      maxLength={60}
      value={text}
      onChange={setText}
      onBlur={done}
      onKeyDown={(event: KeyboardEvent) => event.key === "Enter" && done()}
    />
  );
}
