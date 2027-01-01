// SPDX-License-Identifier: AGPL-3.0-or-later
// The module Treatment Plan (docs/pages/treatment-plan.md): what is planned for a patient, what it costs, and who is expected to pay it.
// It only shows. What changes something stands in its place and says that it is in the Windows app.
import { useLocation, useRouter } from "@tanstack/react-router";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { PageProps } from "../../app/built";
import { useDensity } from "../../app/density";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { type Day, readDate, shortDate } from "../../ui/dates";
import { ChoiceField, NoteField } from "../../ui/Field";
import type { Key } from "../../ui/grid/select";
import { MenuButton } from "../../ui/Menu";
import { Section } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import { isSaved, type Plan, type PreAuth, type Screen } from "./answers";
import { boxesThere, type Coverages, firstShow, opened, planClicked, shownFor, switched } from "./boxes";
import { chosenFields, hasBothFees, hasTaxColumn, shownFields } from "./fields";
import { useKept } from "./kept";
import { Later, laterEntry } from "./Later";
import type { Lists } from "./lists";
import { Plans, PreAuths } from "./PlanLists";
import { Procedures } from "./Procedures";
import { chosenPlan } from "./plans";
import { type Reading, refusalOf, useLists, usePlanRows, useScreen } from "./reading";
import { type ProcedureRow, rowsOf, sumOf, together } from "./rows";
import { SavedRowPanel } from "./SavedRowPanel";
import { AsOf, Benefits, orders, ShowBoxes, SortField } from "./Side";
import { Priorities, RowButtons, settable, Toolbar, ToolMenu } from "./Toolbar";
import styles from "./TreatmentPlan.module.css";

// ---- The address ------------------------------------------------------------------------------------------------------------------

/** `?plan=5531&asOf=2027-01-12`. What can't be read is as if it weren't there. */
function useAddress() {
  const router = useRouter();
  const { pathname, searchStr } = useLocation();
  const given = new URLSearchParams(searchStr);
  const plan = /^[1-9]\d{0,15}$/.test(given.get("plan") ?? "") ? Number(given.get("plan")) : null;
  const day = given.get("asOf") ?? "";
  const asOf = /^\d{4}-\d\d-\d\d$/.test(day) && readDate(day, day).value === day ? day : null;
  /** In the place of this address: a click on a plan is no step that Back goes through. */
  const change = (next: { plan?: number; asOf?: Day | null }) => {
    const wanted = { plan, asOf, ...next };
    const query = [wanted.plan && `plan=${wanted.plan}`, wanted.asOf && `asOf=${wanted.asOf}`]
      .filter(Boolean)
      .join("&");
    router.history.replace(query ? `${pathname}?${query}` : pathname);
  };
  return { plan, asOf, change };
}

// ---- Who is shown, and whether there is something to show --------------------------------------------------------------------------

export function TreatmentPlan({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <Name />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </>
  );
}

/** For those who hear the page. Everybody else sees it in the bar at the side. */
const Name = () => <h1 className="only-read">Treatment Plan</h1>;

function OfPatient({ PatNum }: { PatNum: number }) {
  const address = useAddress();
  const { lists, error, retry } = useLists();
  // Another day counts only where the practice checks frequencies, which is in the lists.
  const asOf = lists?.checksFrequency ? address.asOf : null;
  const reading = useScreen(PatNum, asOf, address.asOf === null || lists !== undefined);
  const trouble = reading.error ?? error;
  const refusal = trouble ? refusalOf(trouble) : null;
  if (refusal && (refusal.isFinal || !reading.screen || !lists))
    return (
      <>
        <Name />
        <Failed
          title={refusal.title}
          request={refusal.request}
          onRetry={() => {
            if (error) retry();
            if (reading.error) reading.retry();
          }}
        >
          <p>{refusal.text}</p>
        </Failed>
      </>
    );
  if (!reading.screen || !lists) return <Loading>Reading the treatment plans</Loading>;
  if (reading.screen.Patient.PatStatus === "Deleted")
    return (
      <>
        <Name />
        <Empty title="Selected patient has been deleted by another workstation.">
          <p>Choose another one with Select Patient, above.</p>
        </Empty>
      </>
    );
  return (
    <>
      <Name />
      {refusal && (
        <Bar kind="danger" actions={<Button onPress={reading.retry}>Try again</Button>}>
          {refusal.title}. What you see may have changed since.
        </Bar>
      )}
      <Everything screen={reading.screen} reading={reading} lists={lists} asOf={asOf} address={address} />
    </>
  );
}

// ---- The page ---------------------------------------------------------------------------------------------------------------------

const upright = "(max-width: 52rem)";
function useIsTablet(): boolean {
  const isUpright = useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(upright);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(upright).matches,
  );
  return useDensity() === "touch" || isUpright;
}

const nobody: ReadonlySet<Key> = new Set();
const nothing = () => {};

function Everything({
  screen,
  reading,
  lists,
  asOf,
  address,
}: {
  screen: Screen;
  reading: Reading;
  lists: Lists;
  asOf: Day | null;
  address: ReturnType<typeof useAddress>;
}) {
  const { PatNum } = screen;
  const router = useRouter();
  const isTablet = useIsTablet();
  const { panel, open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const coverages: Coverages = {
    hasInsurance: screen.PatPlans.length > 0,
    hasDiscountPlan: screen.DiscountPlanSub !== null,
    isInsuranceHidden: lists.hidesInsurance,
  };
  // The rule runs once for each opening of a patient, and not again when somebody else changes something.
  const [kept, keep] = useKept((before) => opened(before ?? firstShow(lists.showsCompleted), coverages));
  const { show } = kept;
  const byTooth = kept.byTooth ?? screen.IsSortedByTooth;

  const { plan, isReading, error, retry } = usePlanRows(PatNum, asOf, chosenPlan(screen.TreatPlans, address.plan));
  const fields = useMemo(() => chosenFields(lists.fields), [lists]);
  const { limits } = show.boxes;
  const rows = useMemo((): readonly ProcedureRow[] => {
    if (!plan) return [];
    const how = { isLimited: limits, hasTaxColumn: hasTaxColumn(fields), hasBothFees: hasBothFees(fields) };
    return rowsOf(screen, plan, lists, how, byTooth);
  }, [screen, plan, lists, fields, limits, byTooth]);
  const sum = useMemo(() => sumOf(rows), [rows]);

  // A click on a plan shows the columns that it has amounts for, as soon as its rows are there.
  const [clicked, setClicked] = useState<number | null>(null);
  if (plan && clicked === plan.TreatPlanNum && !isReading) {
    setClicked(null);
    keep({ show: planClicked(show, sum, coverages) });
  }
  const boxes = shownFor(show, sum);
  const { fees, insurance, discount } = boxes;
  const columns = useMemo(
    () => shownFields(fields, plan?.TPType ?? "Insurance", { fees, insurance, discount }),
    [fields, plan?.TPType, fees, insurance, discount],
  );

  const [chosen, setChosen] = useState<ReadonlySet<Key>>(nobody);
  // A row that somebody else has taken away isn't selected any more.
  const selected = useMemo(
    () => new Set<Key>(rows.filter((row) => chosen.has(row.key)).map((row) => row.key)),
    [rows, chosen],
  );
  const [preAuth, setPreAuth] = useState<ReadonlySet<Key>>(nobody);

  const choosePlan = (TreatPlanNum: number) => {
    setPreAuth(nobody);
    setClicked(TreatPlanNum);
    if (TreatPlanNum === plan?.TreatPlanNum) return;
    setChosen(nobody);
    address.change({ plan: TreatPlanNum });
  };
  const openPlan = ({ TreatPlanNum }: Plan) => void openPanel("treatment-plan", { TreatPlanNum });
  const openRow = ({ key }: ProcedureRow) => {
    if (!plan) return;
    if (!isSaved(plan)) {
      void openPanel("procedure", { ProcNum: key });
      return;
    }
    const { TreatPlanNum } = plan;
    void open(<SavedRowPanel {...{ PatNum, asOf, TreatPlanNum, ProcTPNum: key }} onClose={close} />, {
      name: `row ${key}`,
    });
  };
  const choosePreAuth = (one: PreAuth) => {
    setPreAuth(new Set([one.ClaimNum]));
    // A saved plan has copies, which no preauthorization knows.
    if (!plan || isSaved(plan)) return;
    const numbers = new Set<Key>(rows.filter((row) => one.ProcNums.includes(row.key)).map((row) => row.key));
    setChosen(together(rows, nobody, numbers));
  };

  const procedures = (
    <Procedures
      // Its columns, sorting and opened rows belong to one kind of screen.
      key={isTablet ? "tablet" : "desk"}
      rows={rows}
      fields={columns}
      boxes={boxes}
      lists={lists}
      selected={selected}
      onSelect={(now) => {
        setPreAuth(nobody);
        setChosen(together(rows, selected, now));
      }}
      onOpen={openRow}
      menu={(these) => [
        {
          text: "Open",
          icon: "open",
          keys: "Enter",
          why: these.length === 1 ? undefined : "Select one procedure.",
          onSelect: () => these[0] && openRow(these[0]),
        },
        "line",
        laterEntry("Set Priority"),
        laterEntry("Delete", "Delete"),
        laterEntry("Withdraw Predetermination..."),
      ]}
      isTablet={isTablet}
      empty={
        isReading ? (
          <Loading>Reading the procedures of this plan</Loading>
        ) : plan ? (
          "No procedures on this plan."
        ) : (
          <>
            This patient has no treatment plan.
            {!screen.IsInStep &&
              " If treatment was planned, the plan is made when Treatment Plan is opened in the Windows app."}
          </>
        )
      }
    />
  );
  const note = (
    <NoteField
      label="Note"
      labelHidden={isTablet}
      value={plan?.Note ?? ""}
      onChange={nothing}
      rows={isTablet ? 6 : 3}
      readOnly
    />
  );
  const preAuths = (
    <PreAuths
      preAuths={screen.PreAuths ?? []}
      lists={lists}
      selected={preAuth}
      onSelect={choosePreAuth}
      onOpen={(one) => router.history.push(`/claims/${one.ClaimNum}`)}
    />
  );
  const day = (
    <AsOf
      day={screen.AsOf === reading.today || reading.isOld ? (asOf ?? reading.today) : screen.AsOf}
      today={reading.today}
      isReading={reading.isOld}
      lists={lists}
      onDay={(next) => address.change({ asOf: next })}
    />
  );
  const choices = {
    boxes,
    onSwitch: (box: keyof typeof boxes, isOn: boolean) => keep({ show: switched(show, box, isOn) }),
    coverages,
    isMedical: lists.isMedical,
    isOff: !plan,
  };
  const unread = error ? refusalOf(error) : null;
  const failed = unread && (
    <Bar kind="danger" actions={<Button onPress={retry}>Try again</Button>}>
      {`The procedures of this plan couldn't be read. ${unread.title}`}
    </Bar>
  );
  const count = selected.size > 0 && `${selected.size} selected`;

  if (isTablet)
    return (
      <div className={styles.tablet}>
        <div className={styles.line}>
          <ChoiceField
            label="Treatment plan"
            labelHidden
            value={plan?.TreatPlanNum ?? null}
            choices={screen.TreatPlans.map((one) => ({ value: one.TreatPlanNum, text: planWords(one) }))}
            none="No treatment plans"
            onChange={choosePlan}
            readOnly={!plan}
          />
          <Button why={plan ? undefined : "There is no plan."} onPress={() => plan && openPlan(plan)}>
            Open
          </Button>
          <Later icon="add">New TP</Later>
          <ToolMenu lists={lists} />
        </div>
        <div className={styles.line}>
          {day}
          <span className={styles.space} />
          <MenuButton
            why={plan ? undefined : "There is no plan."}
            entries={boxesThere(coverages, lists.isMedical).map(([box, text]) => ({
              text,
              isChecked: boxes[box],
              onSelect: () => choices.onSwitch(box, !boxes[box]),
            }))}
          >
            Show
          </MenuButton>
          {!lists.hasRandomNumbers && (
            <MenuButton
              why={plan ? undefined : "There is no plan."}
              entries={orders.map(({ value, text }) => ({
                text,
                isChecked: byTooth === (value === 1),
                onSelect: () => keep({ byTooth: value === 1 }),
              }))}
            >
              Sort
            </MenuButton>
          )}
        </div>
        {failed}
        <div className={styles.procedures}>{procedures}</div>
        {(
          [
            ["Note", note],
            ["Benefits", <Benefits key="benefits" screen={screen} />],
            [
              `Pre Authorizations (${screen.PreAuths?.length ?? 0})`,
              <div key="list" className={styles.list}>
                {preAuths}
              </div>,
            ],
          ] as const
        ).map(([title, content]) => (
          <details key={title} className={styles.fold}>
            <summary>{title}</summary>
            {content}
          </details>
        ))}
        {count && (
          <section className={styles.selection} aria-label="Selected procedures">
            <output>{count}</output>
            <MenuButton entries={settable(lists).map(({ name }) => laterEntry(name))}>Priority</MenuButton>
            <RowButtons />
          </section>
        )}
      </div>
    );

  return (
    <div className={`${styles.page} ${panel !== null ? styles.beside : ""}`}>
      <Toolbar lists={lists} />
      <Plans plans={screen.TreatPlans} chosen={plan?.TreatPlanNum} onChoose={choosePlan} onOpen={openPlan} />
      <section className={styles.preAuths} aria-labelledby="pre-authorizations">
        <div className={styles.line}>
          <h2 id="pre-authorizations">Pre Authorizations</h2>
        </div>
        {preAuths}
      </section>
      <section className={styles.main} aria-labelledby="this-plan">
        <div className={styles.line}>
          <h2 id="this-plan">{plan ? plan.Heading || "Procedures" : "Procedures"}</h2>
          <output className={styles.quiet}>{count}</output>
          <span className={styles.space} />
          {day}
        </div>
        <div className={styles.line}>
          <RowButtons />
        </div>
        {failed}
        <div className={styles.procedures}>{procedures}</div>
        {note}
      </section>
      <div className={styles.side}>
        <Section title="Set Priority">
          <Priorities lists={lists} />
        </Section>
        <Section title="Show">
          <ShowBoxes {...choices} />
          {!lists.hasRandomNumbers && (
            <SortField byTooth={byTooth} onChange={(next) => keep({ byTooth: next })} isOff={!plan} />
          )}
        </Section>
        <Section title="Benefits">
          <Benefits screen={screen} />
        </Section>
      </div>
    </div>
  );
}

/** "Saved 12/14/2026: Crown option" */
function planWords(plan: Plan): string {
  const day = isSaved(plan) && plan.DateTP ? ` ${shortDate(plan.DateTP)}` : "";
  return `${plan.TPStatus}${day}: ${plan.Heading}${plan.IsSignedByPatient ? " (signed)" : ""}`;
}
