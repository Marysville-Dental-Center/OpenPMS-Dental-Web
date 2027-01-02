// SPDX-License-Identifier: AGPL-3.0-or-later
// The module Treatment Plan (docs/pages/treatment-plan.md): what is planned for a patient, what it costs, who is expected to pay it, and
// what can be done with it.
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { nameOf } from "../../app/patient";
import { useRights } from "../../app/rights";
import { consentEntry } from "../../app/sheets/consents";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { type Day, readDate, shortDate } from "../../ui/dates";
import type { Arrangement } from "../../ui/grid/arrange";
import type { Key } from "../../ui/grid/select";
import { useKeys } from "../../ui/keys";
import { MenuButton, type MenuEntries, type MenuEntry, type MenuMore } from "../../ui/Menu";
import { showMoney } from "../../ui/money";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import { AddProcsPanel } from "./AddProcsPanel";
import {
  type Action,
  type ActionName,
  arrange,
  builtByNow,
  rowActions,
  type Situation,
  savedPlanActions,
  selectionActions,
  waitsForServer,
} from "./actions";
import { isSaved, type Plan, type PreAuth, type Screen } from "./answers";
import { BenefitsCard, EstimateCard, NoteCard, PreAuthsCard } from "./Cards";
import { useCan } from "./can";
import { columnChoices, partsOfRow } from "./choices";
import { estimateOf, payerOf } from "./estimate";
import { DiscountForm, HeadingForm } from "./Forms";
import { chosenFields, hasBothFees, hasTaxColumn } from "./fields";
import { useFiling } from "./filing";
import { groupsOf, noPriority } from "./groups";
import { useKept } from "./kept";
import type { Lists } from "./lists";
import { Procedures } from "./Procedures";
import { type Boxes, isBoxOn, paperBody, paperOf, type Usual } from "./paper";
import { attachedAs, EmailPlanPanel, ofEmail, PlanPaperPanel } from "./planPaper";
import { chosenPlan } from "./plans";
import { usePreAuthorizing } from "./preAuthorizing";
import { decisionForAll, kindOf, type PredetMark, predetMark, useDecide } from "./predetermination";
import { type Reading, refusalOf, useLists, usePlanRows, usePredeterminations, useScreen } from "./reading";
import { labCase, numbersOf, planAppointment, plannedAlready, savedHeading, savedOtherwise } from "./requests";
import { type ProcedureRow, rowsOf, sumOf, together } from "./rows";
import { SavedRowPanel } from "./SavedRowPanel";
import { numberless, useInStep, usePlanSaves, useReport, useRowSaves } from "./saves";
import { appointmentsOf, scheduleOf, useAppointments } from "./scheduled";
import { planChoices } from "./segments";
import { versionOf } from "./sending";
import styles from "./TreatmentPlan.module.css";
import { useNoFee } from "./useNoFee";
import { WithdrawForm } from "./WithdrawForm";

// ---- The address ------------------------------------------------------------------------------------------------------------------

/** `?plan=5531&asOf=2027-01-12`. What can't be read is as if it weren't there. */
function usePlace() {
  const [given, set] = useAddress();
  const plan = /^[1-9]\d{0,15}$/.test(given.plan ?? "") ? Number(given.plan) : null;
  const day = given.asOf ?? "";
  const asOf = /^\d{4}-\d\d-\d\d$/.test(day) && readDate(day, day).value === day ? day : null;
  // In the place of this address: a click on a plan is no step that Back goes through.
  const choosePlan = (next: number) => set({ plan: String(next) }, { replace: true });
  const chooseDay = (next: Day | null) => set({ asOf: next ?? undefined }, { replace: true });
  return { plan, asOf, choosePlan, chooseDay };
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

/** For those who hear the page. Everybody else sees it in the tabs of the patient. */
const Name = () => <h1 className="only-read">Treatment Plan</h1>;

function OfPatient({ PatNum }: { PatNum: number }) {
  const address = usePlace();
  const { lists, error, retry } = useLists();
  // Another day counts only where the practice checks frequencies, which is in the lists.
  const asOf = lists?.checksFrequency ? address.asOf : null;
  const reading = useScreen(PatNum, asOf, { isOn: address.asOf === null || lists !== undefined });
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
        <Bar kind="danger" actions={<Button onPress={reading.retry}>Retry</Button>}>
          {refusal.title}. What you see may have changed since.
        </Bar>
      )}
      <Everything screen={reading.screen} reading={reading} lists={lists} asOf={asOf} address={address} />
    </>
  );
}

// ---- The page ---------------------------------------------------------------------------------------------------------------------

const nobody: ReadonlySet<Key> = new Set();
/** The key that decides the predeterminations of the selected rows. In the Windows app it was Space, which selects here. */
const predetKey = "Alt+P";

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
  address: ReturnType<typeof usePlace>;
}) {
  const { PatNum } = screen;
  const { today } = reading;
  const rights = useRights();
  const { open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const report = useReport();
  const rowSaves = useRowSaves(PatNum);
  const planSaves = usePlanSaves(PatNum);
  const { decide } = useDecide(PatNum);
  const { preAuthorize } = usePreAuthorizing(PatNum, lists);
  const router = useRouter();
  const can = useCan();
  const notStored = useInStep(PatNum, reading.isOld ? undefined : screen, today);

  const [kept, keep] = useKept();
  const byTooth = kept.byTooth ?? screen.IsSortedByTooth;
  const hasInsurance = screen.PatPlans.length > 0 && !lists.hidesInsurance;
  const isLimited = kept.isLimited || !hasInsurance;

  // ---- What shows ----

  const { plan, isReading, error, retry } = usePlanRows(PatNum, asOf, chosenPlan(screen.TreatPlans, address.plan));
  const isCurrent = plan !== undefined && !isSaved(plan);
  const fields = useMemo(() => chosenFields(lists.fields), [lists]);
  const parts = useMemo(() => partsOfRow(lists.fields), [lists]);
  const rows = useMemo((): readonly ProcedureRow[] => {
    if (!plan) return [];
    return rowsOf(
      screen,
      plan,
      lists,
      { isLimited, hasTaxColumn: hasTaxColumn(fields), hasBothFees: hasBothFees(fields) },
      byTooth,
    );
  }, [screen, plan, lists, fields, isLimited, byTooth]);
  const sum = useMemo(() => sumOf(rows), [rows]);
  const groups = useMemo(() => groupsOf(rows, lists), [rows, lists]);
  const payer = plan ? payerOf(screen, plan, sum, lists.hidesInsurance) : null;
  const columns = useMemo(
    () =>
      columnChoices(lists.fields, payer, {
        shown: kept.columns.shown ?? {},
        ...(kept.columns.order && { order: kept.columns.order }),
      }),
    [lists, payer, kept.columns],
  );

  const appointments = useAppointments(PatNum, plan);
  const stored = useMemo(() => (plan ? appointmentsOf(plan) : new Map()), [plan]);
  const schedules = useMemo(
    () => new Map(groups.map((group) => [group.key, scheduleOf(PatNum, group.rows, stored, appointments, today)])),
    [groups, PatNum, stored, appointments, today],
  );

  const { states } = usePredeterminations(PatNum, screen.TreatPlans.length > 0);
  const marks = useMemo((): ReadonlyMap<number, PredetMark> => {
    const found = (isCurrent ? (plan.Rows ?? []) : []).flatMap((row) => {
      const mark = predetMark(row.PreAuthNeed, states?.get(row.ProcNum));
      return mark ? [[row.ProcNum, mark] as const] : [];
    });
    return new Map(found);
  }, [isCurrent, plan, states]);

  // ---- What is selected ----

  const [chosen, setChosen] = useState<ReadonlySet<Key>>(nobody);
  // A row that somebody else has taken away isn't selected any more.
  const selected = useMemo(
    () => new Set<Key>(rows.filter((row) => chosen.has(row.key)).map((row) => row.key)),
    [rows, chosen],
  );
  const selectedRows = useMemo(() => rows.filter((row) => selected.has(row.key)), [rows, selected]);
  const [preAuth, setPreAuth] = useState<number | null>(null);
  const choosePreAuth = (one: PreAuth) => {
    setPreAuth(one.ClaimNum);
    // A saved plan has copies, which no preauthorization knows.
    if (!isCurrent) return;
    setChosen(
      together(rows, nobody, new Set<Key>(rows.filter((row) => one.ProcNums.includes(row.key)).map((row) => row.key))),
    );
  };

  // ---- What is done ----

  const [form, setForm] = useState<
    | { is: "heading" | "withdraw"; rows: readonly ProcedureRow[] }
    // With the plan as it was then: the sum that one reads is of those fees, so their versions go with the save.
    | { is: "discount"; rows: readonly ProcedureRow[]; plan: Plan }
    | null
  >(null);
  const commitNote = useRef<(() => Promise<boolean>) | null>(null);
  const register = useCallback((commit: (() => Promise<boolean>) | null) => {
    commitNote.current = commit;
  }, []);

  const choosePlan = (TreatPlanNum: number) => {
    setPreAuth(null);
    if (TreatPlanNum === plan?.TreatPlanNum) return;
    setChosen(nobody);
    address.choosePlan(TreatPlanNum);
  };
  const openPlan = () => plan && void openPanel("treatment-plan", { TreatPlanNum: plan.TreatPlanNum });
  const openRow = ({ key }: ProcedureRow) => {
    if (!plan) return;
    if (isCurrent) void openPanel("procedure", { ProcNum: key });
    else if (key <= 0) report(numberless());
    else
      void open(
        <SavedRowPanel {...{ PatNum, asOf, TreatPlanNum: plan.TreatPlanNum, ProcTPNum: key }} onClose={close} />,
        { name: `row ${key}` },
      );
  };
  const openVisit = useCallback((AptNum: number) => void openPanel("appointment", { AptNum }), [openPanel]);
  const mayShow = useNoFee(PatNum);
  const savePlan = async (these: readonly ProcedureRow[], heading: string) => {
    if (!plan) return;
    const done = await rowSaves.savePlan(plan, these, heading, {
      ...(screen.AsOf !== today && { AsOf: screen.AsOf }),
      ...(!isLimited && { WithoutMax: true }),
    });
    if (done.is === "done") choosePlan(done.data);
    else report(done);
  };

  const paper = plan && paperOf(plan);
  const usualBoxes: Usual = {
    ShowFees: true,
    ShowIns: payer !== null,
    ShowDiscount: sum.discount !== 0,
    ShowSubtotals: true,
    ShowTotals: true,
    ShowCompleted: lists.showsCompleted,
    hidden: new Set([
      ...(lists.hidesInsurance ? (["ShowIns"] as const) : []),
      ...(lists.isMedical ? (["ShowCompleted"] as const) : []),
    ]),
  };
  const fileCopy = useFiling(PatNum, lists.copyCategories);
  const situation = (these: readonly ProcedureRow[]): Situation => ({
    plan,
    hasActive: screen.TreatPlans.some((one) => one.TPStatus === "Active"),
    rows: rows.length,
    selected: these.length,
    today,
    rights,
    whyNotSaved: savedOtherwise(screen, today, isLimited, can.savesAsShown),
    isPlanned: plan !== undefined && plannedAlready(plan, these),
    discountType: lists.discountType,
    built: builtByNow,
    addsPicked: can.addsPicked,
    drawsPaper: can.drawsPaper,
    hasPaper: paper?.is === "kept",
    whyNoPaper: paper?.is === "none" ? paper.why : undefined,
  });

  const run = async (name: ActionName, these: readonly ProcedureRow[]): Promise<void> => {
    if (name === "New TP") return void openPanel("treatment-plan", { PatNum });
    if (name === "Add Procs") {
      const active = screen.TreatPlans.find((one) => one.TPStatus === "Active") ?? null;
      return void open(<AddProcsPanel {...{ PatNum, lists }} plan={active} onClose={close} />, { name: "add procs" });
    }
    if (name === "Lab Case") return void openPanel("lab-case", labCase(PatNum, these));
    if (!plan) return;
    // Without any selected it is for all.
    const some = these.length > 0 ? these : rows;
    if (name === "Open") {
      if (these[0]) openRow(these[0]);
      else openPlan();
    } else if (name === "Discount" && plan) setForm({ is: "discount", rows: some, plan });
    else if (name === "Update Fees") await rowSaves.updateFees(plan, () => address.chooseDay(null));
    else if (name === "Save TP") {
      if (commitNote.current && !(await commitNote.current())) return;
      if (!(await mayShow(some, "Save"))) return;
      if (lists.asksHeading) setForm({ is: "heading", rows: some });
      else await savePlan(some, plan.Heading);
    } else if (name === "Sign TP" || name === "Print TP" || name === "Email TP") {
      // The note is on what is signed, printed and sent.
      if (commitNote.current && !(await commitNote.current())) return;
      if (name === "Email TP" && paper?.is === "kept")
        return void openPanel(
          "email-compose",
          { PatNum, Attach: [{ name: attachedAs, DocNum: paper.DocNum }], ...ofEmail },
          { keepsPage: true },
        );
      // What is kept of a signed plan is shown as it was signed. On paper the fees can be left out.
      const hasFees = name === "Sign TP" || isBoxOn(kept.paper, usualBoxes, "ShowFees");
      const does = name === "Sign TP" ? "Sign" : name === "Print TP" ? "Print" : "Email";
      if (paper?.is !== "kept" && hasFees && !(await mayShow(rows, does))) return;
      if (name !== "Sign TP" && paper?.is === "drawn") {
        const bodyWith = (boxes: Boxes) => paperBody(screen, plan, { isLimited, byTooth, today }, boxes);
        const shared = { onFile: fileCopy, onClose: close };
        return void open(
          name === "Print TP" ? (
            <PlanPaperPanel
              {...{ ...shared, bodyWith, usual: usualBoxes }}
              first={kept.paper}
              onBoxes={(boxes) => keep({ paper: boxes })}
            />
          ) : (
            <EmailPlanPanel {...shared} body={bodyWith(kept.paper)} />
          ),
          { name: `${name} ${plan.TreatPlanNum}`, comesBack: name === "Print TP", keepsPage: true },
        );
      }
      router.history.push(`/treatment-plans/${plan.TreatPlanNum}/sign${name === "Print TP" ? "?copy=1" : ""}`);
    } else if (name === "PreAuthorization") await preAuthorize(these);
    else if (name === "Withdraw Predetermination...") setForm({ is: "withdraw", rows: these });
    else if (name === "Delete") {
      const isGone = await (isCurrent ? rowSaves.deleteProcedures(plan, these) : rowSaves.deleteRows(screen, these));
      if (isGone) setChosen(nobody);
    } else if (name === "Plan Appt") void openPanel("appointment", planAppointment(PatNum, these));
    else if (name === "Schedule") {
      const { visits, toSchedule } = scheduleOf(PatNum, these, stored, appointments, today);
      if (toSchedule) void openPanel("appointment", toSchedule);
      else if (visits[0]) openVisit(visits[0].AptNum);
    }
  };
  /** With the selected procedures, as far as the form has a place for them. */
  const openConsent = (SheetDefNum: number | null, these: readonly ProcedureRow[]) => {
    const ProcNums = numbersOf(these);
    void openPanel("patient-forms", {
      PatNum,
      SheetDefNum,
      ...(ProcNums.length > 0 && { ProcNums, TreatmentPlanProcNums: ProcNums }),
    });
  };
  const entryOf = (action: Action, these: readonly ProcedureRow[]): MenuEntry | MenuMore =>
    action.name === "Consent" && !action.why
      ? consentEntry(lists.consents, (SheetDefNum) => openConsent(SheetDefNum, these))
      : entry(action, these);
  const entry = (action: Action, these: readonly ProcedureRow[]): MenuEntry => ({
    text: action.name,
    onSelect: () => void run(action.name, these),
    ...(action.keys && { keys: action.keys }),
    ...(action.needs && { needs: action.needs }),
    ...(action.why && { why: action.why }),
    ...(action.name === "Delete" && { isDanger: true }),
  });
  const button = (action: Action, these: readonly ProcedureRow[], isFirst = false) => (
    <Button key={action.name} kind={isFirst ? "primary" : "plain"} onPress={() => void run(action.name, these)}>
      {action.name}
    </Button>
  );

  /** Set Priority: the practice's names, without those that are hidden. */
  const priorities = (these: readonly ProcedureRow[], say: (name: string) => string = (name) => name): MenuEntry[] => {
    const same = new Set(these.map((row) => row.Priority));
    const one = (Priority: number | null, name: string): MenuEntry => ({
      text: say(name),
      ...(same.size === 1 && same.has(Priority) && { isChecked: true }),
      onSelect: () => plan && void rowSaves.setPriority(plan, these, Priority, name),
    });
    const shown = [...lists.priorities.values()].filter((priority) => !priority.isHidden);
    return [one(null, noPriority), ...shown.map(({ DefNum, name }) => one(DefNum, name))];
  };
  const rowMenu = (these: readonly ProcedureRow[]): MenuEntries => {
    const only = these.length === 1 ? these[0] : undefined;
    const state = only?.ProcNum ? states?.get(only.ProcNum)?.State : undefined;
    return rowActions(situation(these), state).flatMap(
      (action): MenuEntries =>
        action.name === "Set Priority" && !action.why && !action.needs
          ? ["line", ...priorities(these, (name) => `Set Priority: ${name}`), "line"]
          : [entryOf(action, these)],
    );
  };
  const barOf = (these: readonly ProcedureRow[]) => {
    const { others, more } = selectionActions(situation(these));
    return (
      <>
        <strong>{`Patient $${showMoney(sumOf(these).patient)}`}</strong>
        {others.map((action) =>
          action.name === "Set Priority" ? (
            <MenuButton key={action.name} entries={priorities(these)}>
              Set Priority
            </MenuButton>
          ) : (
            button(action, these)
          ),
        )}
        <MenuButton icon="more" iconOnly entries={more.map((action) => entryOf(action, these))}>
          More for the selected procedures
        </MenuButton>
      </>
    );
  };

  const links = lists.links(PatNum);
  const now = situation(selectedRows);
  const { first, others, atList, atPlans, more } = arrange(now);
  const notes = [
    (isCurrent && rows.length > 0 && now.whyNotSaved) || "",
    // As long as nobody knows what the server can, nothing is said about it.
    can.isKnown ? waitsForServer(now) : "",
    now.whyNoPaper ?? "",
  ].filter(Boolean);
  const scheduling = rowActions({ ...situation([]), selected: 1, isPlanned: false }).find(
    ({ name }) => name === "Schedule",
  );
  const canSchedule = isCurrent && scheduling !== undefined && !scheduling.why && !scheduling.needs;
  const onSchedule = useCallback(
    (inputs: Parameters<typeof openPanel<"appointment">>[1]) => void openPanel("appointment", inputs),
    [openPanel],
  );

  const mayDecide = rights.may("PredeterminationDecide");
  const decideSelected = async () => {
    if (!isCurrent || !mayDecide) return;
    const numbers = new Set(selectedRows.map((row) => row.ProcNum));
    const these = (plan.Rows ?? []).filter((row) => numbers.has(row.ProcNum) && !row.ProcNumLab);
    const next = decisionForAll(
      these.map((row) => ({ ProcNum: row.ProcNum, kind: kindOf(row.PreAuthNeed, states?.get(row.ProcNum)) })),
    );
    if (!next) return;
    const done = await decide(next.Decision, next.ProcNums);
    if (done.is !== "done") report(done);
  };
  const remove = rowActions(situation(selectedRows)).find(({ name }) => name === "Delete");
  useKeys([
    {
      keys: "Delete",
      does: "Delete the selected procedures",
      run: () => {
        if (remove && !remove.why && !remove.needs && selectedRows.length > 0) void run("Delete", selectedRows);
      },
    },
    {
      keys: predetKey,
      does: "Predetermination for the selected procedures: yes or no",
      run: () => void decideSelected(),
    },
  ]);

  // ---- The parts ----

  const choices = planChoices(screen.TreatPlans, nameOf);
  const own = choices.plans.find((one) => one.TreatPlanNum === plan?.TreatPlanNum);
  const arrangeColumns = (next: Arrangement) => keep({ columns: next });
  const noteBlocked = !plan
    ? { why: "There is no treatment plan yet." }
    : isCurrent
      ? rights.missingAny(["TPModule", "ChartModule"])
      : savedPlanActions(
          {
            DateTP: plan.DateTP,
            isSigned: plan.IsSignedByPatient || plan.IsSignedByPractice,
            isLocked: plan.IsSignedByPatient || plan.IsSignedByPractice,
          },
          rights,
        ).fields;
  const [toWithdraw] = form?.is === "withdraw" ? form.rows : [];
  const sentState = states?.get(toWithdraw?.ProcNum ?? 0);
  const withdrawn = toWithdraw && sentState ? { row: toWithdraw, state: sentState } : null;
  const unread = error ? refusalOf(error) : null;
  const provided = useMemo(() => new Map(rows.map((row) => [row.key, shortDate(row.date)])), [rows]);
  const dateOf = useCallback((row: ProcedureRow) => provided.get(row.key) ?? "", [provided]);

  return (
    <div className={styles.page}>
      <div className={styles.planBar}>
        {plan && own && (
          // biome-ignore lint/a11y/noStaticElementInteractions: as in the old list, a double click opens the plan; "..." has the same
          <div onDoubleClick={openPlan} role="presentation">
            <Segments
              label="Treatment plans"
              value={plan.TreatPlanNum}
              segments={choices.plans.map(({ TreatPlanNum, title, mark }) => ({
                value: TreatPlanNum,
                text: mark === "signed" ? `${title} ✓ signed` : mark ? `${title} · ${mark}` : title,
              }))}
              onChange={choosePlan}
            />
          </div>
        )}
        <div className={styles.actions}>
          {atPlans.map((action) => button(action, []))}
          {atList.map((action) => button(action, []))}
          <MenuButton
            entries={[
              ...(lists.hasRandomNumbers
                ? []
                : (
                    [
                      ["Tooth", true],
                      ["Order Entered", false],
                    ] as const
                  ).map(([name, is]) => ({
                    text: `Sort by ${name}`,
                    isChecked: byTooth === is,
                    onSelect: () => keep({ byTooth: is }),
                  }))),
              "line",
              ...columns.map(({ id, title, isShown }) => ({
                text: title,
                isChecked: isShown,
                onSelect: () =>
                  keep({ columns: { ...kept.columns, shown: { ...kept.columns.shown, [id]: !isShown } } }),
              })),
              "line",
              { text: "Subtotals, Totals", isChecked: kept.hasSums, onSelect: () => keep({ hasSums: !kept.hasSums }) },
            ]}
          >
            Columns
          </MenuButton>
        </div>
      </div>
      <div className={styles.columns}>
        <div className={styles.main}>
          {own && !isCurrent && <p className={styles.quiet}>{own.about}</p>}
          {notStored && <Bar kind="warning">{notStored}</Bar>}
          {unread && (
            <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
              {`The procedures of this plan couldn't be read. ${unread.title}`}
            </Bar>
          )}
          <Procedures
            groups={groups}
            schedules={schedules}
            sum={sum}
            columns={columns}
            parts={parts}
            payer={payer}
            hasSums={kept.hasSums}
            marks={marks}
            dateOf={dateOf}
            arrangement={kept.columns}
            onArrange={arrangeColumns}
            selected={selected}
            onSelect={(now) => {
              setPreAuth(null);
              setChosen(together(rows, selected, now));
            }}
            onOpen={openRow}
            menu={rowMenu}
            actions={barOf}
            onSchedule={canSchedule ? onSchedule : undefined}
            onVisit={openVisit}
            empty={
              isReading ? (
                <Loading>Reading the procedures of this plan</Loading>
              ) : plan ? (
                "No procedures on this plan."
              ) : (
                "This patient has no treatment plan."
              )
            }
          />
          {plan && (
            <NoteCard
              key={plan.TreatPlanNum}
              plan={plan}
              etag={versionOf(screen, "treatplans", plan.TreatPlanNum)}
              blocked={noteBlocked}
              saveNote={planSaves.saveNote}
              register={register}
            />
          )}
        </div>
        <div className={styles.side}>
          <EstimateCard
            estimate={plan ? estimateOf(rows, sum, { plan, payer, isLimited, asOf: screen.AsOf, today }) : null}
            basis={
              isCurrent
                ? {
                    day: screen.AsOf === today || reading.isOld ? (asOf ?? today) : screen.AsOf,
                    today,
                    isReading: reading.isOld,
                    hasDay: lists.checksFrequency,
                    onDay: address.chooseDay,
                    isLimited,
                    hasLimits: hasInsurance,
                    onLimits: (next) => keep({ isLimited: next }),
                  }
                : null
            }
            notes={notes}
          >
            {first && button(first, selectedRows, true)}
            {others.map((action) => button(action, selectedRows))}
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                ...more.map((action) =>
                  action.name === "Open" ? { text: "Open", onSelect: openPlan } : entryOf(action, selectedRows),
                ),
                ...(links.length > 0 ? (["line", ...links] as const) : []),
              ]}
            >
              More for this plan
            </MenuButton>
          </EstimateCard>
          <BenefitsCard screen={screen} />
          <PreAuthsCard
            preAuths={screen.PreAuths ?? []}
            marks={marks}
            lists={lists}
            chosen={preAuth}
            onChoose={choosePreAuth}
            onPanel={() => void openPanel("predetermination", { PatNum, TreatPlanNum: plan?.TreatPlanNum ?? null })}
          />
        </div>
      </div>
      {form?.is === "discount" && (
        <DiscountForm
          plan={form.plan}
          rows={form.rows}
          percent={lists.discountPercent}
          onSave={async (percent) => {
            const done = await rowSaves.discount(form.plan, form.rows, percent);
            if (done.is !== "done") report(done);
          }}
          onClose={() => setForm(null)}
        />
      )}
      {form?.is === "withdraw" && withdrawn && (
        <WithdrawForm PatNum={PatNum} {...withdrawn} onClose={() => setForm(null)} />
      )}
      {form?.is === "heading" && plan && (
        <HeadingForm
          heading={savedHeading(plan.Heading, screen.TreatPlans)}
          onSave={(heading) => void savePlan(form.rows, heading)}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
