// SPDX-License-Identifier: AGPL-3.0-or-later
// Find a time: the small search beside the old schedule and Advanced Appointment Search in one. The openings are marked in the book itself, and
// one click puts the appointment there.
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import type { PanelProps } from "../../../app/panels";
import { nameOf } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { addDays, type Day, dayWords, timeText, useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { TimeField } from "../../../ui/TimeField";
import { minutesOf } from "../book/answers";
import { type Opening, useMarks, useTake } from "../find/finding";
import { missingFor, searchFor, timesOf, type When, type Wishes, whenOf, whens } from "../find/search";
import styles from "./appointment-search.module.css";

const lists = ["Providers", "Operatories", "Defs", "Prefs", "ApptViews"] as const;
type Named = NonNullable<ReturnType<typeof useLists<(typeof lists)[number]>>["lists"]>;
const none: readonly Opening[] = [];
const keyOf = (one: Opening) => `${one.DateTimeAvail} ${one.OperatoryNum} ${one.ProvNum} ${one.BlockoutType}`;
const dayOf = (one: Opening): Day => one.DateTimeAvail.slice(0, 10);

export default function AppointmentSearch({ inputs: { AptNum }, onClose }: PanelProps<"appointment-search">) {
  const answer = useApi("getAppointmentEdit", { Path: { AptNum }, Query: { Parts: ["LabCases"] } });
  const named = useLists(...lists);
  const window = answer.data?.data;
  const error = answer.error ?? named.error;
  const { title, text, request } = error ? troubleOf(error) : { title: "", text: "", request: null };
  const one = window?.Appointment;
  return (
    <Panel
      title="Find a time"
      about={
        one &&
        [nameOf(window.Patient), one.ProcDescript, `${(one.Pattern?.length ?? 0) * 5} min`].filter(Boolean).join(" · ")
      }
      isNarrow
      onClose={onClose}
    >
      {one && named.lists ? (
        <Search
          AptNum={AptNum}
          length={(one.Pattern?.length ?? 0) * 5}
          ClinicNum={one.ClinicNum ?? null}
          own={(one.IsHygiene && one.ProvHyg) || one.ProvNum || null}
          named={named.lists}
        />
      ) : error ? (
        <Failed title={title} request={request ?? undefined} onRetry={() => void answer.refetch()}>
          <p>{text}</p>
        </Failed>
      ) : window ? (
        <Bar kind="info">This appointment isn't there any more.</Bar>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Search({
  AptNum,
  length,
  ClinicNum,
  own,
  named,
}: {
  AptNum: number;
  length: number;
  ClinicNum: number | null;
  /** The appointment's provider, with whom one looks first. */
  own: number | null;
  named: Named;
}) {
  const today = useToday();
  const [{ date }, setAddress] = useAddress();
  const shownDay = date ?? today;
  const [wishes, setWishes] = useState<Wishes>(() => ({
    providers: new Set(own ? [own] : []),
    // Nobody is given a time today unless they ask for it.
    from: shownDay > today ? shownDay : addDays(today, 1),
    to: null,
    after: null,
    before: null,
    blockouts: new Set(),
    view: 0,
  }));
  const [fault, setFault] = useState<string | null>(null);
  const [isMore, setMore] = useState(false);
  /** The first day of each answer, as one asks for more days. */
  const [starts, setStarts] = useState<readonly Day[]>([]);
  const [found, setFound] = useState<ReadonlyMap<Day, readonly Opening[]>>(new Map());
  const [chosen, setChosen] = useState<Opening | null>(null);
  const change = (next: Partial<Wishes>) => {
    setWishes({ ...wishes, ...next });
    setStarts([]);
    setFound(new Map());
    setChosen(null);
  };
  const openings = useMemo(() => [...found.values()].flat(), [found]);
  useMarks({ AptNum, length, openings, chosen });
  const take = useTake();
  const results = useRef<HTMLElement>(null);
  const why = fault ?? missingFor(wishes);

  const choose = (one: Opening) => {
    setChosen(one);
    if (dayOf(one) !== shownDay) setAddress({ date: dayOf(one) === today ? undefined : dayOf(one) });
  };
  const keep = useCallback(
    (from: Day, items: readonly Opening[]) => setFound((before) => new Map(before).set(from, items)),
    [],
  );
  const providers = named.Providers.filter((one) => !one.IsHidden);
  const all = (isSecondary: boolean) =>
    change({
      providers: new Set(providers.filter((one) => one.IsSecondary === isSecondary).map((one) => one.ProvNum)),
    });
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const at = openings.findIndex((one) => chosen && keyOf(one) === keyOf(chosen)) + step;
    const next = openings[at];
    event.preventDefault();
    event.stopPropagation();
    if (!next) return;
    choose(next);
    results.current?.querySelectorAll<HTMLElement>("[data-opening]")[at]?.focus();
  };
  return (
    <div className={styles.search}>
      <PickManyField
        label="Provider"
        things="providers"
        none="Nobody"
        values={wishes.providers}
        choices={named.Providers.map((one) => ({
          value: one.ProvNum,
          text: [one.LName, one.FName].filter(Boolean).join(", "),
          short: one.Abbr,
          color: fromArgb(one.ProvColor) ?? undefined,
          isHidden: one.IsHidden,
        }))}
        showHidden="Show all"
        onChange={(next) => change({ providers: next })}
      />
      <p className={styles.quick}>
        <Button kind="link" onPress={() => all(false)}>
          All dentists
        </Button>
        <Button kind="link" onPress={() => all(true)}>
          All hygienists
        </Button>
        <Button kind="link" onPress={() => change({ providers: new Set(providers.map((one) => one.ProvNum)) })}>
          Anybody
        </Button>
      </p>
      <DateField
        label="From"
        value={wishes.from}
        onChange={(from, wrong) => {
          setFault(wrong);
          if (from) change({ from });
        }}
      />
      <Segments<When>
        label="Time of day"
        value={whenOf(wishes)}
        segments={[...whens, ...(whenOf(wishes) === "own" ? [{ value: "own" as const, text: "Own" }] : [])]}
        onChange={(when) => when !== "own" && change(timesOf[when])}
      />
      <Button kind="link" onPress={() => setMore(!isMore)} aria={{ "aria-expanded": isMore }}>
        {isMore ? "Less" : "More: to, times, blockouts, view"}
      </Button>
      {isMore && (
        <>
          <DateField
            label="To"
            hint="Empty: two years on."
            value={wishes.to}
            onChange={(to, wrong) => {
              setFault(wrong);
              if (!wrong) change({ to });
            }}
          />
          <TimeField
            label="Starting after"
            value={wishes.after}
            onChange={(after, wrong) => {
              setFault(wrong);
              if (!wrong) change({ after });
            }}
          />
          <TimeField
            label="Starting before"
            value={wishes.before}
            onChange={(before, wrong) => {
              setFault(wrong);
              if (!wrong) change({ before });
            }}
          />
          <PickManyField
            label="Blockouts"
            hint="None: those that the appointment's type is meant for."
            things="blockouts"
            none="None"
            values={wishes.blockouts}
            choices={defsOf(named.Defs, "BlockoutTypes")
              // Over these nobody is scheduled.
              .filter((one) => !one.ItemValue.includes("NS"))
              .map((one) => ({
                value: one.DefNum,
                text: one.ItemName,
                color: fromArgb(one.ItemColor) ?? undefined,
              }))}
            onChange={(blockouts) => change({ blockouts })}
          />
          <ChoiceField
            label="Operatories"
            value={wishes.view}
            choices={[
              { value: 0, text: "All" },
              ...named.ApptViews.map((one) => ({ value: one.ApptViewNum, text: `View: ${one.Description}` })),
            ]}
            onChange={(view) => change({ view })}
          />
        </>
      )}
      <section ref={results} className={styles.results} aria-label="Openings">
        {why ? (
          <p className={styles.quiet}>{why}</p>
        ) : (
          [wishes.from, ...starts].map((from, index) => (
            <Days
              key={from}
              body={searchFor({ AptNum, ClinicNum }, wishes, from, named)}
              from={from}
              onFound={keep}
              onMore={index === starts.length ? (next) => setStarts([...starts, next]) : undefined}
              isFirst={index === 0}
              chosen={chosen}
              named={named}
              onChoose={choose}
              onKeyDown={onKeyDown}
              onTake={take && ((one) => take(AptNum, one))}
            />
          ))
        )}
      </section>
    </div>
  );
}

/** One answer: up to ten days with an opening. */
function Days({
  body,
  from,
  onFound,
  onMore,
  isFirst,
  chosen,
  named,
  onChoose,
  onKeyDown,
  onTake,
}: {
  body: ReturnType<typeof searchFor>;
  from: Day;
  onFound: (from: Day, items: readonly Opening[]) => void;
  /** Only the last one has the button. */
  onMore: ((from: Day) => void) | undefined;
  isFirst: boolean;
  chosen: Opening | null;
  named: Named;
  onChoose: (one: Opening) => void;
  /** Up and down go from one to the next, and the book shows its day. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  onTake: ((one: Opening) => void) | null;
}) {
  const today = useToday();
  const { data, error, refetch } = useApi(
    "searchAppointmentOpenings",
    { Body: body },
    // Whatever is booked meanwhile takes a time away.
    { old: { types: ["appointment.*", "schedule.*", "scheduleop.*", "operatory.*"] } },
  );
  const items = (data?.data.Items ?? none) as readonly Opening[];
  useEffect(() => onFound(from, items), [onFound, from, items]);
  if (error && !data) {
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={() => void refetch()}>
        <p>{text}</p>
      </Failed>
    );
  }
  if (!data) return <Loading>Looking for a time</Loading>;
  const { HasMore, DateSearchedTo } = data.data;
  return (
    <>
      {items.length > 0 && (
        <ul className={styles.openings}>
          {items.map((one) => {
            const operatory = named.Operatories.find((each) => each.OperatoryNum === one.OperatoryNum)?.OpName;
            const provider = named.Providers.find((each) => each.ProvNum === one.ProvNum)?.Abbr;
            const blockout = named.Defs.find((each) => each.DefNum === one.BlockoutType)?.ItemName;
            const when = `${dayWords(dayOf(one), today)}, ${timeText(minutesOf(one.DateTimeAvail))}`;
            const isChosen = chosen !== null && keyOf(chosen) === keyOf(one);
            return (
              <li key={keyOf(one)} className={isChosen ? styles.chosen : undefined}>
                <button
                  type="button"
                  data-opening=""
                  aria-pressed={isChosen}
                  onClick={() => onChoose(one)}
                  onKeyDown={onKeyDown}
                >
                  <strong>{when}</strong>
                  <small>{[operatory, provider, blockout].filter(Boolean).join(" · ")}</small>
                </button>
                <Button
                  kind={isChosen ? "primary" : "plain"}
                  aria={{ "aria-label": `Take ${when}` }}
                  onPress={() => onTake?.(one)}
                  {...(!onTake && { why: "Show the day or the week first." })}
                >
                  Take it
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {items.length === 0 && (!HasMore || onMore) && (
        <p className={styles.quiet}>
          {HasMore
            ? `Nothing until ${dayWords(DateSearchedTo, today)}.`
            : isFirst
              ? "There is no such time."
              : "There are no more."}
        </p>
      )}
      {HasMore && onMore && <Button onPress={() => onMore(addDays(DateSearchedTo, 1))}>More days</Button>}
    </>
  );
}
