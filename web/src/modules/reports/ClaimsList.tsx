// SPDX-License-Identifier: AGPL-3.0-or-later
// Outstanding Insurance Claims: one works in this list. Claims are marked, and then given to somebody or their tracking is changed; what is
// known of the one that is clicked stands beside the list. The rules are in claims.ts.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, useMemo, useState } from "react";
import { ApiError, currentSession } from "../../api/client";
import { useApi } from "../../app/data";
import { isPrefOn, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { addressFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Mark, Status } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { PickManyField } from "../../ui/PickField";
import styles from "./ClaimsList.module.css";
import { type Choices, daysIn } from "./choices";
import {
  ageOf,
  briefDay,
  type Claim,
  claimColumns,
  claimOf,
  countText,
  type Delivery,
  deliveriesOf,
  factsOf,
  mostPatients,
  putIn,
  usersFor,
} from "./claims";
import { PeriodRow } from "./PeriodRow";
import { rangeIn } from "./period";
import { TrackingPanel } from "./TrackingPanel";
import { columnsOf, type Line, linesOf } from "./table";
import { choiceWords, optionName, tableName } from "./words";
import type { FiltersProps, ListProps, Work } from "./work";

const Limit = 1000;
/** So many claims the API takes with one save. */
const most = 1000;
const report = "OutstandingInsClaims";

// ---- Names, columns -------------------------------------------------------------------------------------------------------------------

const useNames: NonNullable<Work["useNames"]> = (names) => {
  const { lists } = useLists("GroupPermissions", "UserGroupAttaches");
  return useMemo(
    () => (lists ? { ...names, users: usersFor(names.users, lists.GroupPermissions, lists.UserGroupAttaches) } : names),
    [names, lists],
  );
};

/** What isn't on its way. Whoever may not see deliveries sees an empty column, as where nothing is wrong. */
function useDeliveries(isOn: boolean): (claim: Claim) => Delivery | undefined {
  const held = useApi("listClearinghouseDeliveries", { Query: { State: "Held", Limit } }, { isOn });
  const failed = useApi("listClearinghouseDeliveries", { Query: { State: "Failed", Latest: true, Limit } }, { isOn });
  const mailings = useApi("listClearinghouseMailings", { Query: { Limit } }, { isOn });
  const all = useMemo(
    () => deliveriesOf(held.data?.data.Items ?? [], failed.data?.data.Items ?? [], mailings.data?.data.Items ?? []),
    [held.data, failed.data, mailings.data],
  );
  return useMemo(
    () =>
      ({ ClaimNum }) =>
        all.get(ClaimNum),
    [all],
  );
}

const useSheets: NonNullable<Work["useSheets"]> = ({ run }, _, names) => {
  const { lists } = useLists("DisplayFields");
  const { isKnown, may } = useRights();
  const deliveryOf = useDeliveries(isKnown && (may("ClaimSend") || may("ClaimView")));
  return useMemo(() => {
    const [table] = run?.Tables ?? [];
    if (!table) return [];
    return [
      {
        title: tableName(report, table.Key),
        columns: claimColumns({
          table,
          all: columnsOf(report, table, names, true),
          setUp: lists?.DisplayFields ?? [],
          names,
          withPatNum: isPrefOn(names.lists.Prefs, "ReportsShowPatNum"),
          deliveryOf,
        }),
        lines: linesOf(table, names),
      },
    ];
  }, [run, names, lists, deliveryOf]);
};

// ---- Choices above the list -----------------------------------------------------------------------------------------------------------

const preAuths = [
  ["Include", "Including Preauths"],
  ["Exclude", "Excluding Preauths"],
  ["Only", "Only Show Preauths"],
] as const;

function Filters({ choices, take, running: { run }, names }: FiltersProps) {
  const today = useToday();
  const { Used } = run ?? {};
  const change = (next: Partial<Choices>) => take({ ...choices, ...next }, { replace: true });
  const option = (next: Record<string, unknown>) => change({ options: { ...choices.options, ...next } });
  const preAuth = String(choices.options.PreAuths ?? "Include");
  const users = (choices.options.Users as readonly number[] | undefined) ?? [];
  const me = currentSession()?.User.UserNum;
  const old = choices.old ?? { min: ageOf(Used?.DateTo, today), max: ageOf(Used?.DateFrom, today) };
  const { Tracking, TrackingError, DateBy, IncludeSuppressed } = choices.options;
  return (
    <>
      {isPrefOn(names.lists.Prefs, "OutstandingInsReportDateFilterTab") ? (
        <PeriodRow
          range={choices.range ?? rangeIn({ from: Used?.DateFrom ?? undefined, to: Used?.DateTo ?? undefined }) ?? null}
          onChange={(range) => change({ range, old: undefined })}
        />
      ) : (
        // A new one for other days, so that what is typed begins with them.
        <DaysOld key={`${old.min} ${old.max}`} old={old} onDone={(next) => change({ old: next, range: undefined })} />
      )}
      <MenuButton
        entries={preAuths.map(([value, text]) => ({
          text,
          isChecked: value === preAuth,
          onSelect: () => option({ PreAuths: value === "Include" ? undefined : value }),
        }))}
      >
        {preAuths.find(([value]) => value === preAuth)?.[1] ?? "Preauth Options"}
      </MenuButton>
      <span className={styles.pick}>
        <PickManyField
          label="Treat Provs"
          labelHidden
          none="All Treat Provs"
          things="Treat Provs"
          values={new Set(choices.provs)}
          choices={[...names.providers, { number: 0, name: "No provider" }].map(({ number, name }) => ({
            value: number,
            text: name,
          }))}
          onChange={(provs) => change({ provs: [...provs] })}
        />
      </span>
      <Carrier key={choices.text} text={choices.text ?? ""} onDone={(text) => change({ text })} />
      <span className={styles.pick}>
        <PickManyField
          label="For User"
          labelHidden
          none="For User: all"
          things="users"
          values={new Set(users)}
          choices={[{ number: 0, name: "Unassigned" }, ...names.users].map(({ number, name }) => ({
            value: number,
            text: name,
          }))}
          onChange={(next) => option({ Users: next.size > 0 ? [...next] : undefined })}
        />
      </span>
      {me !== undefined && (
        <Button
          pressed={users.length === 1 && users[0] === me && !choices.clinics?.length}
          onPress={() => change({ clinics: undefined, options: { ...choices.options, Users: [me] } })}
        >
          Mine
        </Button>
      )}
      {typeof DateBy === "string" && DateBy !== "DateSent" && <Mark>{choiceWords("DateBy", DateBy)}</Mark>}
      {typeof Tracking === "number" && (
        <Mark>{`${optionName("Tracking")}: ${Tracking ? names.definition(Tracking) : "None"}`}</Mark>
      )}
      {typeof TrackingError === "number" && (
        <Mark>{`${optionName("TrackingError")}: ${names.definition(TrackingError)}`}</Mark>
      )}
      {IncludeSuppressed === true && <Mark>{optionName("IncludeSuppressed")}</Mark>}
    </>
  );
}

const onEnter = (done: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Enter") done();
};

function DaysOld({
  old,
  onDone,
}: {
  old: NonNullable<Choices["old"]>;
  onDone: (old: NonNullable<Choices["old"]>) => void;
}) {
  const [min, setMin] = useState(String(old.min ?? ""));
  const [max, setMax] = useState(String(old.max ?? ""));
  const [least, greatest] = [daysIn(min), daysIn(max)];
  const fault = (days: number | null | undefined) =>
    days === null ? "Must be a number of days, 50000 at most." : undefined;
  const isCrossed = typeof least === "number" && typeof greatest === "number" && greatest < least;
  const done = () => {
    if (least === null || greatest === null || isCrossed) return;
    if (least !== old.min || greatest !== old.max) onDone({ min: least, max: greatest });
  };
  const shared = { inputMode: "numeric" as const, letters: 4, maxLength: 5, onBlur: done, onKeyDown: onEnter(done) };
  return (
    <fieldset className={styles.old}>
      <legend>Days Old</legend>
      <TextField {...shared} label="Days Old (min)" value={min} onChange={setMin} fault={fault(least)} />
      <TextField
        {...shared}
        label="(max)"
        value={max}
        onChange={setMax}
        fault={isCrossed ? "Must not be less than the other." : fault(greatest)}
      />
    </fieldset>
  );
}

function Carrier({ text: first, onDone }: { text: string; onDone: (text: string) => void }) {
  const [text, setText] = useState(first);
  const done = () => text.trim() !== first && onDone(text.trim());
  return (
    <TextField
      label="Carrier"
      labelHidden
      placeholder="Carrier"
      letters={14}
      maxLength={255}
      value={text}
      onChange={setText}
      onBlur={done}
      onKeyDown={onEnter(done)}
    />
  );
}

// ---- The list -------------------------------------------------------------------------------------------------------------------------

const keyOf = (line: Line) => line.key;
const inRow = new Set(["DateService", "DateSent", "DateSentOrig", "TrackingDate"]);
const kinds = { Failed: "danger", "To mail": "attention", Held: "attention" } as const;

function List({ title, sheet, running, names }: ListProps) {
  const [table] = running.run?.Tables ?? [];
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const router = useRouter();
  const { select } = usePatient();
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const assign = useSave("assignClaimTrackings");
  const zero = useSave("zeroOutClaims");
  const me = currentSession()?.User;

  const today = useToday();
  const columns = useMemo(
    () =>
      sheet.columns.map((column): Column<Line> => {
        if (column.id === "Delivery")
          return {
            ...column,
            show: (line) => {
              const text = column.text(line) as keyof typeof kinds | "";
              return text && <Status kind={kinds[text]}>{text}</Status>;
            },
          };
        return inRow.has(column.id) ? { ...column, show: (line) => briefDay(column.text(line), today) } : column;
      }),
    [sheet.columns, today],
  );
  if (!table) return null;
  const read = (line: Line) => claimOf(table, line);
  const claims = sheet.lines.map(read);
  // Marks stay with the claims when the list is read again, and not with the places in it.
  const selected = new Set(sheet.lines.filter((_, at) => marked.has(claims[at]?.ClaimNum ?? 0)).map(keyOf));
  const chosen = claims.filter(({ ClaimNum }) => marked.has(ClaimNum));

  const reread = (saved: readonly Claim[]) => {
    const patients = new Set(saved.map(({ PatNum }) => PatNum).filter((PatNum) => PatNum !== null));
    if (patients.size === 0 || patients.size > mostPatients) running.again();
    else running.part({ PatNums: [...patients] }, (run, part) => putIn(run, part, patients));
  };
  const refused = (what: string, error: unknown) => {
    const { title, text } = troubleOf(error);
    tell({ kind: "danger", text: [what, title, text].filter(Boolean).join(" ") });
  };
  const tooMany = (of: readonly Claim[]) =>
    of.length > most ? { why: `At most ${most.toLocaleString("en-US")} claims at a time.` } : {};

  const assignTo = async (of: readonly Claim[], UserNum: number, name: string) => {
    const saved = await assign.save({ Body: { ClaimNums: of.map(({ ClaimNum }) => ClaimNum), UserNum } });
    if (!saved.ok) return refused("Not assigned.", saved.error);
    tell({ kind: "done", text: `${countText(of.length)}: ${UserNum === 0 ? "unassigned" : `assigned to ${name}`}` });
    reread(of);
  };
  const assignEntries = (of: readonly Claim[]): MenuEntries => [
    ...(me
      ? [{ text: "Assign to Me", ...tooMany(of), onSelect: () => void assignTo(of, me.UserNum, me.UserName) }]
      : []),
    { text: "Unassign", ...tooMany(of), onSelect: () => void assignTo(of, 0, "") },
    "line",
    ...names.users.map(({ number, name }) => ({
      text: `Assign to ${name}`,
      ...tooMany(of),
      onSelect: () => void assignTo(of, number, name),
    })),
  ];
  const track = (of: readonly Claim[]) =>
    void open(
      <TrackingPanel
        claims={of.map(({ ClaimNum }) => ClaimNum)}
        names={names}
        onSaved={() => {
          close();
          tell({ kind: "done", text: `${countText(of.length)}: custom tracking updated` });
          reread(of);
        }}
        onClose={close}
      />,
    );
  const zeroOut = async (of: readonly Claim[]) => {
    if (of.some(({ ClaimType }) => ClaimType === "PreAuth"))
      return tell({ kind: "danger", text: "Cannot clear preauths with zero dollar payments." });
    const isSure = await ask({
      title: "Zero Claims?",
      text: `This clears out ${countText(of.length)} with zero dollar payments. Changes can only be reverted manually.`,
      yes: "Zero Claims",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await zero.save({ Body: { ClaimNums: of.map(({ ClaimNum }) => ClaimNum) } });
    if (!saved.ok) {
      refused("Not cleared.", saved.error);
      // Some of them may have been received by somebody else meanwhile.
      if (saved.error instanceof ApiError) reread(of);
      return;
    }
    tell({ kind: "done", text: `${countText(of.length)}: cleared with zero dollar payments` });
    reread(of);
  };
  const openClaim = ({ ClaimNum }: Claim) => router.history.push(recordAt("claim", ClaimNum) ?? "/");
  const goToAccount = async ({ PatNum }: Claim) => {
    if (PatNum === null) return;
    await select(PatNum);
    router.history.push(addressFor("account", "", PatNum) ?? "/");
  };
  const zeroEntry = (of: readonly Claim[]) => ({
    text: "Zero Claims",
    isDanger: true,
    onSelect: () => void zeroOut(of),
    ...tooMany(of),
    ...missing("SecurityAdmin"),
  });
  const openEntries = (one: Claim): MenuEntries => [
    { text: "Open Claim", keys: "Enter", ...missing("ClaimView"), onSelect: () => openClaim(one) },
    {
      text: "Go to Account",
      ...(one.PatNum === null && { why: "The patient is gone." }),
      onSelect: () => void goToAccount(one),
    },
  ];
  const buttons = (of: readonly Claim[], more: MenuEntries) => (
    <>
      <MenuButton kind="primary" busy={assign.isSaving} entries={assignEntries(of)}>
        Assign User
      </MenuButton>
      <Button {...tooMany(of)} {...missing("UpdateCustomTracking")} onPress={() => track(of)}>
        Update Custom Tracking
      </Button>
      <MenuButton icon="more" iconAfter={undefined} iconOnly entries={more}>
        More
      </MenuButton>
    </>
  );
  const [one] = chosen.length === 1 ? chosen : [];
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={columns}
          rowKey={keyOf}
          selection="many"
          hasChecks
          selected={selected}
          onSelect={(keys) =>
            setMarked(new Set(sheet.lines.filter(({ key }) => keys.has(key)).map((line) => read(line).ClaimNum)))
          }
          onOpen={(line) => openClaim(read(line))}
          menu={(lines) => {
            const of = lines.map(read);
            const [first] = of;
            return [...(first && of.length === 1 ? openEntries(first) : []), ...assignEntries(of)];
          }}
          actions={(lines) => buttons(lines.map(read), [zeroEntry(lines.map(read))])}
          startsCompact
          empty="No outstanding claims with these choices."
        />
      </div>
      {one && (
        <aside className={styles.beside} aria-label={`Claim of ${String(one.Patient ?? "")}`}>
          <div className={styles.buttons}>{buttons(chosen, [...openEntries(one), "line", zeroEntry(chosen)])}</div>
          {factsOf(one).map(({ title, facts }) => (
            <Card key={title} title={title}>
              <Facts facts={facts} />
            </Card>
          ))}
        </aside>
      )}
    </div>
  );
}

export const claims: Work = { useNames, useSheets, Filters, List };
