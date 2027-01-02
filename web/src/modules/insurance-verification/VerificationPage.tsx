// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance verification: whose coverage and benefits must be checked before the visit, who does it, and how far it is (FormInsVerificationList).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { currentSession } from "../../api/client";
import { useAddress } from "../../app/address";
import { useInPractice, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { defsOf, prefOf, useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { hasFeature } from "../../app/picking/server";
import { addressFor as pageFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { narrow, upright, useMedia } from "../../app/useMedia";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { fromArgb } from "../../ui/colors";
import { addDays, dayWords, shortDate, useToday } from "../../ui/dates";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Status } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Loading } from "../../ui/States";
import { Beside } from "./Beside";
import { ChangePanel } from "./ChangePanel";
import { FilterPanel } from "./FilterPanel";
import { addressFor, countOf, type Filter, filterOf, hasMedicaid, type Part, parts, queryFor, rangeOf } from "./filter";
import { HistoryPanel } from "./HistoryPanel";
import {
  assignable,
  type Check,
  dueOf,
  dueText,
  keyOf,
  lastTouched,
  lastVerified,
  type Named,
  numbersOf,
  patientOf,
  payerText,
  type Row,
  userName,
  whenText,
} from "./rows";
import { most, useWork, type What } from "./useWork";
import styles from "./Verification.module.css";

const names = [
  "Prefs",
  "Defs",
  "Userods",
  "UserClinics",
  "UserGroupAttaches",
  "GroupPermissions",
  "Clinics",
  "Carriers",
] as const;
const none: readonly never[] = [];
const empties: Readonly<Record<Part, string>> = {
  mine: "Nothing is assigned to you for these days.",
  all: "Nothing has to be verified for these days.",
  past: "Nothing is past due.",
  assign: "Everything for these days is assigned.",
};

export function VerificationPage() {
  const { missingAny, isKnown } = useRights();
  const needed = missingAny(["InsPlanVerifyList", "InsuranceVerification"]);
  const { lists, error, refetch } = useLists(...names);
  return (
    <div className={styles.page}>
      {needed.needs || needed.why ? (
        <>
          <PageHead title="Insurance verification" />
          <Empty title="Nothing to show">
            <p>{blockedText(needed)}</p>
          </Empty>
        </>
      ) : lists && isKnown ? (
        <List lists={lists} />
      ) : (
        <>
          <PageHead title="Insurance verification" />
          {error ? <NotRead error={error} onRetry={refetch} /> : <Loading />}
        </>
      )}
    </div>
  );
}

/** Assignments of more than 30 days ago go when the list opens, as in the window. Nobody waits for it: it only tidies. */
function useTidying(isOn: boolean) {
  const { save } = useSave("clearExpiredInsVerifies", { hasOwnRule: true });
  const isDone = useRef(false);
  useEffect(() => {
    if (!isOn || isDone.current) return;
    isDone.current = true;
    // The server tells every page when something went, so the list reads itself again.
    void save({});
  }, [isOn, save]);
}

/** What the server read from the payers by itself, where it does that. At most 31 days at once. */
function usePayers(from: string, to: string): ReadonlyMap<number, Check> {
  const { missingAny } = useRights();
  const features = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const last = addDays(from, 31);
  const { data } = useApi(
    "listWorkflowFrequencyChecks",
    { Query: { DateFrom: from, DateTo: to < last ? to : last, Limit: 1000 } },
    {
      isOn:
        hasFeature(features, "/workflow/jobs", "PayerHistory") && !missingAny(["TPModule", "AppointmentsModule"]).needs,
      keepsLast: true,
      old: { types: ["workflow.*", "appointment.*"] },
    },
  );
  // These times come as UTC, and those of the list as the practice's.
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  return useMemo(() => {
    const local = (time: string) => {
      const { day, minutes } = inPractice(time);
      return timeAt(day, minutes);
    };
    return new Map(
      (data?.data.Items ?? none).map((one): [number, Check] => [
        one.AptNum,
        { ...one, DateTimeRead: one.DateTimeRead ? local(one.DateTimeRead) : null },
      ]),
    );
  }, [data, inPractice, timeAt]);
}

function List({ lists }: { lists: Named }) {
  const today = useToday();
  const router = useRouter();
  const memory = useQueryClient();
  const tell = useTell();
  const me = currentSession()?.User;
  const [address, setAddress] = useAddress();
  const { Prefs, Defs } = lists;
  const filter = useMemo(() => filterOf(address, Prefs, me?.UserNum), [address, Prefs, me?.UserNum]);
  const usual = useMemo(() => filterOf({ list: filter.part }, Prefs, me?.UserNum), [filter.part, Prefs, me?.UserNum]);
  const answer = useApi(
    "listInsVerifyWorklist",
    { Query: queryFor(filter, Prefs, me?.UserNum, today) },
    { keepsLast: true },
  );
  const rows = (answer.data?.data.Items ?? none) as readonly Row[];
  const { from, to } = rangeOf(filter, Prefs, today);
  const checks = usePayers(from, to);

  const { missing } = useRights();
  const needed = missing("InsuranceVerification");
  useTidying(!needed.needs && !needed.why);
  const { verify, change, assign, isSaving } = useWork(filter, usual.days);
  const payer = useSave("readWorkflowFrequencyCheck");
  const { open, close, panel } = useSidePanel();
  const { select } = usePatient();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.filter((row) => selected.has(keyOf(row)));
  const [only] = chosen.length === 1 ? chosen : [];
  const users = useMemo(() => assignable(lists, filter.clinics), [lists, filter.clinics]);
  const hasClinics = prefOf(Prefs, "EasyNoClinics") === "0";

  /** Something stands beside the list: then the columns that one needs least make room. */
  const hasPanel = panel !== null && panel !== undefined;
  const isTight = hasPanel || only !== undefined;
  const columns = useMemo((): readonly Column<Row>[] => {
    const less = (isNarrow || isTight) && { isExtra: true };
    const least = isUpright && { isExtra: true };
    const status = ({ InsVerify }: Row) => Defs.find(({ DefNum }) => DefNum === InsVerify.DefNum);
    return [
      {
        id: "visit",
        head: "Visit",
        width: 140,
        isFixed: true,
        text: (row) => whenText(row.AptDateTime),
        sortBy: (row) => row.AptDateTime,
      },
      { id: "patient", head: "Patient", width: 120, grow: 1, text: patientOf, look: () => ({ isBold: true }) },
      ...(hasClinics
        ? [
            {
              id: "clinic",
              head: "Clinic",
              width: 84,
              ...less,
              text: (row: Row) => lists.Clinics.find((one) => one.ClinicNum === row.ClinicNum)?.Abbr || "None",
            },
          ]
        : []),
      { id: "carrier", head: "Carrier", width: 110, grow: 1, text: (row) => row.CarrierName ?? "" },
      ...(hasMedicaid(Prefs)
        ? [
            {
              id: "filing",
              head: "Plan is",
              width: 76,
              ...less,
              text: (row: Row) => (row.IsMedicaid ? "Medicaid" : "Standard"),
            },
          ]
        : []),
      { id: "due", head: "What is due", width: 90, text: dueText },
      {
        id: "verified",
        head: "Last verified",
        width: 92,
        ...(isUpright || isTight ? { isExtra: true } : undefined),
        text: (row) => shortDate(lastVerified(row)) || "Never",
        sortBy: lastVerified,
      },
      ...(checks.size > 0
        ? [
            {
              id: "payer",
              head: "From the payer",
              width: 116,
              ...least,
              text: (row: Row) => payerText(checks.get(row.AptNum)),
            },
          ]
        : []),
      {
        id: "status",
        head: "Status",
        width: 120,
        text: (row) => status(row)?.ItemName ?? "",
        show: (row) => {
          const one = status(row);
          return one && <Status color={fromArgb(one.ItemColor) ?? undefined}>{one.ItemName}</Status>;
        },
      },
      {
        id: "touched",
        head: "Status Date",
        width: 140,
        isExtra: true,
        text: (row) => whenText(lastTouched(row)),
        sortBy: lastTouched,
      },
      {
        id: "assigned",
        head: "Assigned to",
        width: 90,
        ...(isUpright || hasPanel ? { isExtra: true } : undefined),
        text: ({ InsVerify }) => userName(lists.Userods, InsVerify.UserNum),
      },
      {
        id: "note",
        head: "Note",
        width: 140,
        isExtra: true,
        isWrapped: true,
        text: ({ InsVerify }) => InsVerify.Note ?? "",
      },
    ];
  }, [lists, Defs, Prefs, checks, hasClinics, isNarrow, isTight, isUpright, hasPanel]);

  const openPlan = (row: Row) =>
    router.history.push(
      (dueOf(row).eligibility
        ? `${recordAt("insurance plan", row.PlanNum ?? 0)}?patplan=${row.PatPlanNum}&from=verification`
        : recordAt("insurance plan", row.PlanNum ?? 0)) ?? "/",
    );
  const openChange = (of: readonly Row[]) =>
    void open(
      <ChangePanel rows={of} lists={lists} clinics={filter.clinics} me={me?.UserNum} change={change} onClose={close} />,
      { name: `verification ${of.map(keyOf).join(" ")}` },
    );
  const many = (of: readonly Row[]): Blocked =>
    needed.needs || needed.why
      ? needed
      : numbersOf(of).length > most
        ? { why: `At most ${most.toLocaleString("en-US")} at once.` }
        : {};
  const setStatus = async (of: readonly Row[], DefNum: number, text: string) => {
    const trouble = await change(of, { DefNum });
    const count = of.length === 1 ? "1 row" : `${of.length} rows`;
    tell(trouble ? { kind: "danger", text: trouble } : { kind: "done", text: `${text}: ${count}` });
  };
  const assignEntries = (of: readonly Row[]): MenuEntries => [
    ...(me && users.some(({ value }) => value === me.UserNum)
      ? [{ text: "Me", ...many(of), onSelect: () => void assign(of, me.UserNum, me.UserName) }]
      : []),
    { text: "Nobody", ...many(of), onSelect: () => void assign(of, 0, "") },
    "line",
    ...users.map(({ value, text }) => ({
      text,
      isChecked: of.length === 1 && of[0]?.InsVerify.UserNum === value,
      ...many(of),
      onSelect: () => void assign(of, value, text),
    })),
  ];
  const statusEntries = (of: readonly Row[]): MenuEntries => [
    ...defsOf(Defs, "InsuranceVerificationStatus").map((one) => ({
      text: one.ItemName,
      isChecked: of.length === 1 && of[0]?.InsVerify.DefNum === one.DefNum,
      ...many(of),
      onSelect: () => void setStatus(of, one.DefNum, one.ItemName),
    })),
    { text: "None", ...many(of), onSelect: () => void setStatus(of, 0, "No status") },
  ];
  const verifyEntries = (row: Row): MenuEntries => {
    const { eligibility, benefits } = dueOf(row);
    const all: readonly (readonly [What, string, boolean])[] = [
      ["both", "Verify Both", Boolean(eligibility && benefits)],
      ["eligibility", "Verify Patient Eligibility", Boolean(eligibility)],
      ["benefits", "Verify Insurance Benefits", Boolean(benefits)],
    ];
    return all
      .filter(([, , isDue]) => isDue)
      .map(([what, text]) => ({ text, ...needed, onSelect: () => void verify(row, what) }));
  };
  const placeEntries = (row: Row): MenuEntries => [
    {
      text: dueOf(row).eligibility ? "Go to Patient Plan" : "Go to Insurance Plan",
      keys: "Enter",
      onSelect: () => openPlan(row),
    },
    {
      text: "Go to Patient",
      ...missing("FamilyModule"),
      onSelect: () => void select(row.PatNum).then(() => router.history.push(pageFor("family", "", row.PatNum) ?? "/")),
    },
    {
      text: "History",
      onSelect: () =>
        void open(<HistoryPanel row={row} lists={lists} onClose={close} />, { name: `verifications ${keyOf(row)}` }),
    },
  ];
  const workEntries = (of: readonly Row[]): MenuEntries => [
    { text: "Assign to User", entries: assignEntries(of) },
    { text: "Set Verify Status to", entries: statusEntries(of) },
    { text: "Status and note", ...many(of), onSelect: () => openChange(of) },
  ];
  const menu = (of: readonly Row[]): MenuEntries => {
    const [row] = of.length === 1 ? of : [];
    return row
      ? [...verifyEntries(row), "line", ...workEntries(of), "line", ...placeEntries(row)]
      : of.length > 0
        ? workEntries(of)
        : [];
  };

  const askPayer = async (row: Row) => {
    const asked = await payer.save({ Path: { AptNum: row.AptNum }, Body: { PlanNum: row.PlanNum ?? null } });
    void memory.invalidateQueries({ queryKey: ["listWorkflowFrequencyChecks"] });
    if (asked.ok) tell({ kind: "done", text: "The payer is asked. The answer shows here as soon as it is there." });
    else {
      const { title, text } = troubleOf(asked.error);
      tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    }
  };
  const count = countOf(filter, Prefs, me?.UserNum);
  const check = only && checks.get(only.AptNum);
  const verifies = only ? verifyEntries(only) : none;
  const setFilter = (next: Filter) => setAddress(addressFor(next, Prefs, me?.UserNum));
  return (
    <>
      <PageHead
        title="Insurance verification"
        actions={
          <Button
            iconAfter="down"
            onPress={() =>
              void open(
                <FilterPanel
                  filter={filter}
                  usual={usual}
                  lists={lists}
                  assigned={rows.flatMap((row) => Object.values(dueOf(row)).map((one) => one.UserNum ?? 0))}
                  me={me?.UserNum}
                  onDone={setFilter}
                  onClose={close}
                />,
                { name: `filters ${filter.part}` },
              )
            }
          >
            {count > 0 ? `Filters: ${count}` : "All filters"}
          </Button>
        }
      >
        <Segments<Part>
          label="Which"
          value={filter.part}
          segments={parts.map(({ value, text }) => ({
            value,
            text: value === filter.part && answer.data && !answer.isPlaceholderData ? `${text} ${rows.length}` : text,
          }))}
          onChange={(part) => setFilter({ ...filter, part, user: filterOf({ list: part }, Prefs, me?.UserNum).user })}
        />
        <span>{from === to ? dayWords(from, today) : `${dayWords(from, today)} – ${dayWords(to, today)}`}</span>
      </PageHead>
      {!answer.data ? (
        answer.error ? (
          <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          {answer.error && (
            <Bar kind="warning" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
              The list couldn't be read again. What stands here may be old.
            </Bar>
          )}
          <div className={styles.both}>
            <div className={styles.list} aria-busy={answer.isPlaceholderData}>
              <Grid
                label="Insurance verification"
                rows={rows}
                columns={columns}
                rowKey={keyOf}
                selection="many"
                hasChecks
                selected={selected}
                onSelect={setSelected}
                arrangement={arrangement}
                onArrange={setArrangement}
                onOpen={openPlan}
                menu={menu}
                actions={(of) => (
                  <>
                    <MenuButton kind="primary" busy={isSaving} entries={assignEntries(of)}>
                      Assign
                    </MenuButton>
                    <MenuButton entries={statusEntries(of)}>Status</MenuButton>
                    <Button {...many(of)} onPress={() => openChange(of)}>
                      Status and note
                    </Button>
                  </>
                )}
                empty={empties[filter.part]}
              />
            </div>
            {only && !hasPanel && (
              <Beside
                key={keyOf(only)}
                row={only}
                note={only.InsVerify.Note ?? ""}
                buttons={
                  <>
                    {verifies.length > 1 ? (
                      <MenuButton kind="primary" busy={isSaving} entries={verifies}>
                        Verified
                      </MenuButton>
                    ) : (
                      <Button
                        kind="primary"
                        busy={isSaving}
                        {...needed}
                        onPress={() => void verify(only, dueOf(only).eligibility ? "eligibility" : "benefits")}
                      >
                        Verified
                      </Button>
                    )}
                    <Button {...needed} onPress={() => openChange([only])}>
                      Status and note
                    </Button>
                    <MenuButton
                      icon="more"
                      iconOnly
                      entries={[
                        { text: "Assign to User", entries: assignEntries([only]) },
                        "line",
                        ...placeEntries(only),
                      ]}
                    >
                      More for this row
                    </MenuButton>
                  </>
                }
                check={check}
                payerButton={
                  <Button
                    kind="subtle"
                    busy={payer.isSaving}
                    {...needed}
                    {...(check?.State === "Waiting" && { why: "It is asked already." })}
                    onPress={() => void askPayer(only)}
                  >
                    Read again
                  </Button>
                }
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
