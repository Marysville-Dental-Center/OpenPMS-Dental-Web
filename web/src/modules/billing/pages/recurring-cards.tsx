// SPDX-License-Identifier: AGPL-3.0-or-later
// CC Recurring Charges: the saved cards that are due, and what was charged before (docs/pages/recurring-cards.md).
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { useAddress } from "../../../app/address";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { PageHead } from "../../../ui/Card";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { useChargeRun } from "../charges/useChargeRun";
import { useWords, type Words } from "../lists";
import { Needs, Trouble } from "../parts";
import { DueList } from "../recurring/DueList";
import { forceFirst, hasProcessor } from "../recurring/due";
import { Past } from "../recurring/Past";
import { useAll } from "../useAll";

type Lists = NonNullable<ReturnType<typeof useLists<"Programs" | "ProgramProperties">>["lists"]>;

export default function RecurringCards() {
  const { missing } = useRights();
  const { needs } = missing("AccountModule");
  const { words, error, refetch } = useWords();
  const { lists } = useLists("Programs", "ProgramProperties");
  if (needs) return <Needs title="CC Recurring Charges" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words || !lists) return <Loading />;
  return <Cards words={words} lists={lists} />;
}

const maybe =
  "No answer came, so the cards may be being charged now. Press Refresh, and look at History, before you charge again.";
/** Inactive cards come along, and the page leaves them out: so one sees them at once. */
const query = { IncludeInactive: true };
const names: Readonly<Record<string, string>> = {
  EdgeExpress: "Global Payments V1",
  MeetInTheCloud: "Global Payments V2",
  Xcharge: "X-Charge",
  PayConnect: "PayConnect",
  PaySimple: "PaySimple",
};

function Cards({ words, lists }: { words: Words; lists: Lists }) {
  const [{ view, run: runInAddress }, setAddress] = useAddress();
  const isHistory = view === "history";
  const isSetUp = hasProcessor(lists.Programs);
  const due = useAll("listDueRecurringCharges", query, { isOn: isSetUp });
  const charge = useChargeRun(maybe);
  const processors = useMemo(() => {
    const on = Object.keys(names).flatMap(
      (name) => lists.Programs.find(({ ProgName, Enabled }) => ProgName === name && Enabled) ?? [],
    );
    return on.length > 1
      ? on.map(({ ProgramNum, ProgName }) => ({ num: ProgramNum, name: names[ProgName] ?? ProgName }))
      : [];
  }, [lists]);

  // The run goes on without the page. Its number stands in the address, so that it is there again.
  const { watch } = charge;
  const asked = Number(runInAddress) > 0 ? Number(runInAddress) : null;
  const shown = charge.run?.RunNum ?? null;
  const watched = useRef<number | null>(null);
  const { refetch } = due;
  useEffect(() => {
    if (asked === null || asked === shown || watched.current === asked) return;
    watched.current = asked;
    void watch(asked).then(() => refetch());
  }, [asked, shown, watch, refetch]);
  useEffect(() => {
    if (shown === null || watched.current === shown) return;
    watched.current = shown;
    setAddress({ run: String(shown) }, { replace: true });
  }, [shown, setAddress]);

  const active = (due.items ?? []).filter(({ IsRecurringActive }) => IsRecurringActive ?? true).length;
  const head = (actions: ReactNode) => (
    <PageHead title="CC Recurring Charges" actions={actions}>
      <Segments
        label="View"
        value={isHistory ? "history" : "due"}
        segments={[
          { value: "due", text: due.items ? `Due ${active}` : "Due" },
          { value: "history", text: "History" },
        ]}
        onChange={(next) => setAddress({ view: next === "history" ? next : undefined })}
      />
    </PageHead>
  );
  return (
    <div className={styles.page}>
      {isHistory ? (
        <>
          {head(null)}
          <Past words={words} />
        </>
      ) : !isSetUp ? (
        <>
          {head(null)}
          <Bar kind="info">
            The PayConnect, PaySimple, Global Payments V1, or Global Payments V2 program link must be enabled in order
            to use the CC Recurring Charges feature.
          </Bar>
        </>
      ) : (
        <DueList
          words={words}
          list={due}
          charge={charge}
          firstForce={forceFirst(lists.Programs, lists.ProgramProperties)}
          processors={processors}
          head={head}
          onClose={() => {
            charge.clear();
            setAddress({ run: undefined }, { replace: true });
          }}
        />
      )}
    </div>
  );
}
