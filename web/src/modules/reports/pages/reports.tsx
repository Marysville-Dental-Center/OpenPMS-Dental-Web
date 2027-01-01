// SPDX-License-Identifier: AGPL-3.0-or-later
// All reports at once, in the practice's groups, with the period that each one opens with. docs/pages/reports.md.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { addressFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button, blockedText } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { MenuButton } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Empty, Failed, Loading } from "../../../ui/States";
import { catalogLists, type Entry, favoritesOf, fits, type Group, groupsOf } from "../catalog";
import { takesPeriod } from "../opens";
import { PeriodRow } from "../PeriodRow";
import { type Range, rangeIn } from "../period";
import { Star } from "../Star";
import styles from "./reports.module.css";

const views = [
  { value: "all", text: "All" },
  { value: "favorites", text: "Favorites" },
] as const;

/** The groups of each of the four columns, as in the old window. What the practice doesn't have leaves no gap. */
const columns = [["Production and Income", "Daily"], ["Monthly"], ["Lists"]];

export default function Reports() {
  const router = useRouter();
  const today = useToday();
  const [{ from, to, view }, setAddress] = useAddress();
  const range = rangeIn({ from, to }) ?? { from: today, to: today };
  const rights = useRights();
  const { lists, error, refetch } = useLists(...catalogLists);
  const groups = useMemo(() => (lists ? groupsOf(lists, rights) : undefined), [lists, rights]);
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const isFavorites = view === "favorites";
  const found = (isFavorites ? favoritesOf(groups ?? []) : (groups ?? []).flatMap(({ entries }) => entries)).filter(
    (one) => fits(one, typed),
  );
  const addressOf = ({ slug }: Entry) =>
    `/reports/${slug}${takesPeriod(slug) ? `?from=${range.from}&to=${range.to}` : ""}`;
  const go = (address: string | null) => address && router.history.push(address);
  const onKeyDown = (event: KeyboardEvent) => {
    const first = found.find((one) => !blockedText(one.blocked));
    if (event.key === "Enter" && typed.trim() && first) go(addressOf(first));
  };
  const setRange = (next: Range) => {
    const isToday = next.from === today && next.to === today;
    setAddress(isToday ? { from: undefined, to: undefined } : { ...next }, { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageHead
        title="Reports"
        actions={
          <>
            <Button onPress={() => go(addressFor("graphs"))} {...rights.missing("GraphicalReports")}>
              Graphic Reports
            </Button>
            <Button onPress={() => go(addressFor("laser-labels"))}>Laser Labels</Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Setup",
                  onSelect: () => go(addressFor("setup-manage", "Setup > Manage > Reports")),
                  ...rights.missing("Setup"),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      >
        <Segments
          label="Which reports"
          value={isFavorites ? "favorites" : "all"}
          segments={views}
          onChange={(next) => setAddress({ view: next === "all" ? undefined : next })}
        />
        <TextField
          ref={field}
          label="Find a report"
          labelHidden
          type="search"
          placeholder="Find a report"
          letters={24}
          value={typed}
          onChange={setTyped}
          onKeyDown={onKeyDown}
        />
      </PageHead>
      <section className={styles.period} aria-label="Period">
        <strong>Every report opens with this period</strong>
        <PeriodRow range={range} onChange={setRange} />
      </section>
      {error && !lists ? (
        <Trouble error={error} onRetry={refetch} />
      ) : !groups ? (
        <Loading>Loading the reports</Loading>
      ) : isFavorites ? (
        <Favorites entries={found} isFiltered={typed.trim() !== ""} addressOf={addressOf} />
      ) : (
        <All groups={groups} shown={new Set(found)} isFiltered={typed.trim() !== ""} addressOf={addressOf} />
      )}
    </div>
  );
}

function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

interface Shown {
  isFiltered: boolean;
  addressOf: (entry: Entry) => string;
}

function NothingFound() {
  return (
    <Empty title="No report has these words">
      <p>The search at the top looks everywhere.</p>
    </Empty>
  );
}

function All({
  groups,
  shown,
  isFiltered,
  addressOf,
}: Shown & { groups: readonly Group[]; shown: ReadonlySet<Entry> }) {
  const cards = groups
    .map(({ title, entries }) => ({ title, entries: entries.filter((one) => shown.has(one)) }))
    .filter(({ entries }) => entries.length > 0);
  if (isFiltered && cards.length === 0) return <NothingFound />;
  const draw = ({ title, entries }: Group) => (
    <Card key={title} title={title}>
      <ul className={styles.entries}>
        {entries.map((one) => (
          <li key={one.key}>
            <Name entry={one} addressOf={addressOf} />
            {one.isFavorite && <Star />}
          </li>
        ))}
      </ul>
    </Card>
  );
  const isNamed = ({ title }: Group) => columns.some((column) => column.includes(title));
  return (
    <div className={styles.columns}>
      {columns.map((column) => {
        const own = cards.filter(({ title }) => column.includes(title));
        return own.length > 0 && <div key={column[0]}>{own.map(draw)}</div>;
      })}
      <div>
        {cards.filter((one) => !isNamed(one)).map(draw)}
        {!isFiltered && <Elsewhere />}
      </div>
    </div>
  );
}

/** A report that opens, or one that says why it doesn't. */
function Name({ entry, addressOf }: { entry: Entry } & Pick<Shown, "addressOf">) {
  const reason = blockedText(entry.blocked);
  if (!reason)
    return (
      <Link className={styles.opens} to={addressOf(entry)}>
        {entry.name}
      </Link>
    );
  return (
    <details className={styles.locked}>
      <summary>
        <span>{entry.name}</span>
        <Icon name="lock" />
        <span className="only-read">Locked</span>
      </summary>
      <p>{reason}</p>
    </details>
  );
}

function Favorites({ entries, isFiltered, addressOf }: Shown & { entries: readonly Entry[] }) {
  if (entries.length === 0)
    return isFiltered ? (
      <NothingFound />
    ) : (
      <Empty title="No favorites">
        <p>They are chosen for the whole practice, in Setup &gt; Manage &gt; Reports.</p>
      </Empty>
    );
  return (
    <table className={styles.favorites}>
      <caption className="only-read">Favorites</caption>
      <thead>
        <tr>
          <th scope="col">Report</th>
          <th scope="col">Group</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((one) => (
          <tr key={one.key}>
            <td>
              <span className={styles.name}>
                <Star />
                <Name entry={one} addressOf={addressOf} />
              </span>
            </td>
            <td>{one.group}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What stood at the foot of the old window. */
function Elsewhere() {
  return (
    <Card title="Printed in other places">
      <div className={styles.notes}>
        <p>All appointment lists, with recall and confirmations</p>
        <p>Labels, letters and postcards: where they are written</p>
        <p>Deposit slips, accounting, sent claims and images: on their own pages</p>
        <p>Measure Calc, the EHR measures of a provider for a period: in the Windows app, in a patient's EHR window</p>
        <p>User Query and Custom Reports end, as in the Windows app</p>
      </div>
    </Card>
  );
}
