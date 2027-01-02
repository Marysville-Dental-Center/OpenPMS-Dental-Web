// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Referral (FrmReferralSelect.xaml.cs, IsSelectionMode): the sources with the filters of their list, one of which another module takes. A
// new one is taken as soon as it is saved.
import { useMemo, useState } from "react";
import type { PanelProps } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { token } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { faultText } from "../asking";
import styles from "../lists/Lists.module.css";
import { NewReferral } from "../lists/NewReferral";
import { ReferralPanel } from "../lists/ReferralPanel";
import { type Draft, nameOf, type Referral, removeText, type Source, wordsIn } from "../lists/referral";
import { has } from "../lists/rules";
import { useSources } from "../lists/useSources";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** Somebody chooses a source, adds one or changes one. The panel closes first, and then `onPick` gets the one that was chosen. */
    referrals: {
      onPick: (source: { ReferralNum: number; IsDoctor: boolean }) => void;
      /** Only a doctor can be taken. */
      doctorsOnly?: boolean;
    };
  }
}

type Step =
  | { is: "list" }
  | { is: "asking" }
  | { is: "new"; first: { PatNum: number | null; draft: Draft } }
  /** `isTaken`: it was to be added and was there already, so Save takes it. */
  | { is: "one"; ReferralNum: number; isTaken: boolean };
const list: Step = { is: "list" };
const none: ReadonlySet<Key> = new Set();
const keyOf = (row: Referral) => row.ReferralNum;
const first = { why: "Please select a referral first" };

export default function SelectReferral({ inputs: { onPick, doctorsOnly = false }, onClose }: PanelProps<"referrals">) {
  const { rows, error, refetch, sieve, specialtyOf, shared, referrals, remove } = useSources();
  const { missing } = useRights();
  const ask = useAsk();
  const [step, setStep] = useState<Step>(list);
  const [typed, setTyped] = useState("");
  const [selected, setSelected] = useState(none);
  const found = useMemo(() => (rows ?? []).filter((row) => has(wordsIn(row), typed)), [rows, typed]);
  const marked = found.find((row) => selected.has(keyOf(row)));
  const [fault, setFault] = useState<string>();
  const take = ({ ReferralNum, IsDoctor }: Source) => {
    if (doctorsOnly && !IsDoctor) return setFault("Please select a doctor referral.");
    onClose();
    onPick({ ReferralNum, IsDoctor });
  };
  const back = () => setStep(list);
  /** The list in Setup asks the same. */
  const removeAsked = async (row: Referral) => {
    const text = `${nameOf(row)}. ${removeText}`;
    return (await ask({ title: "Delete this referral?", text, yes: "Delete", isDanger: true }))
      ? remove(row)
      : undefined;
  };
  const edit = (row: Referral, isTaken = false) => setStep({ is: "one", ReferralNum: row.ReferralNum, isTaken });

  if (shared && step.is === "asking")
    return (
      <NewReferral
        referrals={referrals}
        onOld={(old) => edit(old, true)}
        onNew={(given) => setStep({ is: "new", first: given })}
        onClose={back}
      />
    );
  if (shared && (step.is === "new" || step.is === "one")) {
    const isTaken = step.is === "new" || step.isTaken;
    const all = {
      ...{ lists: shared.lists, clinics: shared.clinics },
      onSaved: (source: Source) => {
        shared.onSaved();
        if (isTaken) take(source);
      },
      onClose: back,
    };
    if (step.is === "new") return <ReferralPanel {...all} first={step.first} />;
    const row = referrals.find((one) => one.ReferralNum === step.ReferralNum);
    return <ReferralPanel {...all} number={step.ReferralNum} {...(row && { remove: () => removeAsked(row) })} />;
  }
  const columns: readonly Column<Referral>[] = [
    { id: "last", head: "LastName", width: 130, grow: 1, text: (row) => row.LName },
    { id: "first", head: "FirstName", width: 80, text: (row) => row.FName },
    { id: "middle", head: "MI", width: 30, isExtra: true, text: (row) => row.MName.slice(0, 1).toUpperCase() },
    { id: "title", head: "Title", width: 50, text: (row) => row.Title },
    { id: "specialty", head: "Specialty", width: 80, text: specialtyOf },
    { id: "patient", head: "Patient", width: 52, align: "center", text: (row) => (row.PatNum ? "X" : "") },
    { id: "business", head: "Business Name", width: 120, grow: 1, text: (row) => row.BusinessName },
    { id: "note", head: "Note", width: 140, grow: 1, isExtra: true, text: (row) => row.Note },
  ];
  return (
    <Panel
      title="Select Referral"
      isWide
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onClose={onClose}
      hasCancel
      buttons={
        <>
          <Button kind="primary" {...(!marked && first)} onPress={() => marked && take(marked)}>
            OK
          </Button>
          <Button {...(!marked && first)} onPress={() => marked && edit(marked)}>
            Edit
          </Button>
          <Button icon="add" {...missing("ReferralAdd")} onPress={() => setStep({ is: "asking" })}>
            Add
          </Button>
        </>
      }
    >
      <div className={styles.sieve}>
        <TextField label="Search" type="search" letters={22} value={typed} onChange={setTyped} />
        {sieve}
        <span role="status" className={styles.count}>{`${found.length} results found`}</span>
      </div>
      {error ? (
        <Failed title={faultText(error)} onRetry={refetch} />
      ) : !rows ? (
        <Loading />
      ) : (
        <div className={styles.sources}>
          <Grid
            label="Referrals to choose from"
            rows={found}
            columns={columns}
            rowKey={keyOf}
            selection="one"
            selected={selected}
            onSelect={(next) => {
              setSelected(next);
              setFault(undefined);
            }}
            onOpen={(row) => edit(row)}
            rowLook={(row) => (row.IsHidden ? { ink: token("--text-secondary") } : undefined)}
            startsCompact
            empty="Nothing was found."
          />
        </div>
      )}
    </Panel>
  );
}
