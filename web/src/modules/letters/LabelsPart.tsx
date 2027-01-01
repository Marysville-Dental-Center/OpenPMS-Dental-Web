// SPDX-License-Identifier: AGPL-3.0-or-later
// A label of the patient, of a carrier or of a referral: chosen, seen and printed. It is always new, and is kept nowhere.
import { useEffect, useMemo, useRef, useState } from "react";
import { ask } from "../../api/client";
import { useApi } from "../../app/data";
import { emptyIn } from "../../app/letters/many";
import { measured } from "../../app/letters/measure";
import { useLists } from "../../app/lists";
import { useSave } from "../../app/saving";
import { type Filled, isText } from "../../app/sheets/drawing";
import { usePrintSheets } from "../../app/sheets/usePrintSheets";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { RadioField } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { covered, coveredSheet } from "./covered";
import { fitted } from "./fit";
import styles from "./Letters.module.css";
import { type Label, labelsFor } from "./labels";
import { usePatientName, useReferrals } from "./reading";
import { wordsFor } from "./words";

export function LabelsPart({ PatNum }: { PatNum: number }) {
  const name = usePatientName(PatNum);
  const { lists, error: listError, refetch } = useLists("Prefs", "SheetDefs", "SheetFieldDefs");
  const plans = useApi("getPatientInsuranceSummary", { Query: { PatNum } }, { old: { types: ["patplan.*"], PatNum } });
  const { referrals, error: referralError, retry } = useReferrals(PatNum);
  const items = plans.data?.data.Items;
  const labels = useMemo(() => {
    if (!lists) return null;
    const carriers = (items ?? []).flatMap(({ Carrier }) =>
      Carrier?.CarrierNum ? [{ CarrierNum: Carrier.CarrierNum, CarrierName: Carrier.CarrierName ?? "" }] : [],
    );
    return labelsFor({ PatNum, name }, lists, carriers, referrals ?? []);
  }, [PatNum, name, lists, items, referrals]);
  const [chosen, setChosen] = useState<string | null>(null);
  if (!labels)
    return listError ? <Failed title={wordsFor(listError)} onRetry={refetch} /> : <Loading>Reading the labels</Loading>;
  const label = labels.find((one) => one.key === chosen) ?? labels[0];
  // The patient's own labels are there all the same.
  const missing = [plans.error && "insurance", referralError && "referrals"].filter(Boolean);
  return (
    <div className={styles.part}>
      {missing.length > 0 && (
        <Bar
          kind="warning"
          actions={
            <Button
              onPress={() => {
                if (plans.error) void plans.refetch();
                if (referralError) retry();
              }}
            >
              Retry
            </Button>
          }
        >
          {`The patient's ${missing.join(" and ")} couldn't be read, so those labels are missing here. ${wordsFor(plans.error ?? referralError)}`}
        </Bar>
      )}
      <RadioField
        label="Label"
        value={label?.key ?? null}
        choices={labels.map((one) => ({ value: one.key, text: [one.name, one.about].filter(Boolean).join(" · ") }))}
        onChange={setChosen}
      />
      {label && (
        <Preview
          key={JSON.stringify(label.fill)}
          label={label}
          PatNum={PatNum}
          texts={lists?.SheetFieldDefs.filter((one) => one.SheetDefNum === label.fill.SheetDefNum).map(
            (one) => one.FieldValue,
          )}
        />
      )}
    </div>
  );
}

/** What stands on it, from top to bottom. */
const linesOf = ({ Fields }: Filled): { key: number; text: string; size: number }[] =>
  Fields.map((field, key) => ({ field, key }))
    .filter(({ field }) => isText(field) && field.FieldValue?.trim())
    .toSorted(
      (one, other) =>
        (one.field.YPos ?? 0) - (other.field.YPos ?? 0) || (one.field.XPos ?? 0) - (other.field.XPos ?? 0),
    )
    .map(({ field, key }) => ({ key, text: field.FieldValue ?? "", size: field.FontSize || 12 }));

function Preview({
  label,
  PatNum,
  texts = [],
}: {
  label: Label;
  PatNum: number;
  /** What a layout of the practice has in its fields. */
  texts?: readonly string[] | undefined;
}) {
  const today = useToday();
  const [filled, setFilled] = useState<Filled | null>(null);
  const [trouble, setTrouble] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [isBusy, setBusy] = useState(false);
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const fill = useRef(label.fill);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is another read
  useEffect(() => {
    const stop = new AbortController();
    setTrouble("");
    ask("fillSheet", { Body: fill.current }, { signal: stop.signal }).then(
      ({ data }) => !stop.signal.aborted && setFilled(fitted(data, measured)),
      (error: unknown) => !stop.signal.aborted && setTrouble(wordsFor(error)),
    );
    return () => stop.abort();
  }, [attempt]);
  const print = async () => {
    if (!filled || isBusy) return;
    setBusy(true);
    setTrouble("");
    try {
      const Body = {
        Kind: "Sheet",
        Action: "Printed",
        Date: today,
        ...label.log,
        ...(label.isOfPatient && { PatNum }),
      };
      const noted = await save({ Body: Body as Parameters<typeof save>[0]["Body"] });
      if (!noted.ok) throw noted.error;
      await put([filled]);
    } catch (error) {
      setTrouble(`Not printed. ${wordsFor(error)}`);
    }
    setBusy(false);
  };
  const lines = filled ? linesOf(coveredSheet(filled, texts)) : [];
  const isCovered = filled !== null && linesOf(filled).some(({ text }, at) => text !== lines[at]?.text);
  const empty = filled ? emptyIn(filled) : [];
  return (
    <>
      {paper}
      <Section title="Preview">
        {trouble && (
          <Bar
            kind="danger"
            actions={!filled && <Button onPress={() => setAttempt((count) => count + 1)}>Retry</Button>}
          >
            {trouble}
          </Bar>
        )}
        {empty.length > 0 && <Bar kind="warning">{`Left empty, as nothing is known: ${empty.join(", ")}.`}</Bar>}
        {filled ? (
          <div className={styles.label}>
            {lines.map(({ key, text }) => (
              <p key={key}>{text}</p>
            ))}
            {isCovered && <p className={styles.quiet}>{covered}</p>}
            {lines.length === 0 && <p className={styles.quiet}>Nothing would stand on this label.</p>}
          </div>
        ) : (
          !trouble && <Loading>Filling the label</Loading>
        )}
      </Section>
      <div className={styles.line}>
        <Button
          kind="primary"
          icon="print"
          busy={isBusy}
          why={!filled ? "The label isn't filled yet." : lines.length === 0 ? "Nothing would stand on it." : undefined}
          onPress={() => void print()}
        >
          Print Label
        </Button>
      </div>
    </>
  );
}
