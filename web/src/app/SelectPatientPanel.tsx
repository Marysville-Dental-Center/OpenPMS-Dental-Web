// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patient (FrmPatientSelect of the Windows app): one field for everything, its many fields below with More fields.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { DateField } from "../ui/DateField";
import { shortDate, useToday } from "../ui/dates";
import { CheckField, Fields, TextField } from "../ui/Field";
import type { Arrangement, Column } from "../ui/grid/arrange";
import { Grid } from "../ui/grid/Grid";
import type { Key } from "../ui/grid/select";
import { Panel } from "../ui/Panel";
import { ifRead } from "../ui/wrong";
import { addFamily, beginFamily } from "./newFamily";
import { useAdding } from "./otherProgram";
import { useSidePanel } from "./panel";
import { useOpenPanel } from "./panels";
import { notOpen, type PatientRow, usePatient, usePatients } from "./patient";
import { newPatientFrom, searchesFor, type Wanted } from "./patient-search";
import { placeAt } from "./places";
import { troubleOf } from "./problems";
import { useRights } from "./rights";
import type { SelectPatientProps } from "./SelectPatient";
import styles from "./SelectPatient.module.css";
import { usePatientSearch, useSettled } from "./usePatientSearch";

/** As many as the Windows app shows at once. */
const page = 40;

const statuses: Partial<Record<PatientRow["PatStatus"], string>> = { NonPatient: "Non-patient" };

const columns: readonly Column<PatientRow>[] = [
  { id: "LName", head: "Last Name", width: 110, grow: 2, text: (row) => row.LName },
  { id: "FName", head: "First Name", width: 90, grow: 1, text: (row) => row.FName },
  { id: "MiddleI", head: "MI", width: 28, text: (row) => row.MiddleI ?? "", isExtra: true },
  { id: "Preferred", head: "Pref Name", width: 80, text: (row) => row.Preferred ?? "" },
  { id: "Age", head: "Age", width: 36, align: "right", text: (row) => String(row.Age ?? "") },
  {
    id: "Birthdate",
    head: "Birthdate",
    width: 84,
    align: "right",
    text: (row) => (row.Birthdate ? shortDate(row.Birthdate) : ""),
  },
  { id: "WirelessPhone", head: "Wireless Ph", width: 98, text: (row) => row.WirelessPhone ?? "" },
  { id: "HmPhone", head: "Hm Phone", width: 98, text: (row) => row.HmPhone ?? "" },
  { id: "WkPhone", head: "Wk Phone", width: 98, text: (row) => row.WkPhone ?? "", isExtra: true },
  { id: "PatStatus", head: "Status", width: 70, text: (row) => statuses[row.PatStatus] ?? row.PatStatus },
  { id: "Address", head: "Address", width: 120, grow: 1, text: (row) => row.Address ?? "", isExtra: true },
  { id: "City", head: "City", width: 90, text: (row) => row.City ?? "", isExtra: true },
  { id: "ChartNumber", head: "ChartNum", width: 70, text: (row) => row.ChartNumber ?? "", isExtra: true },
  { id: "Email", head: "Email", width: 140, text: (row) => row.Email ?? "", isExtra: true },
  { id: "PatNum", head: "PatNum", width: 64, align: "right", text: (row) => String(row.PatNum) },
];
/** By these the API sorts all who were found, not only those on the screen. */
const sortable: ReadonlySet<string> = new Set([
  "PatNum",
  "LName",
  "FName",
  "Age",
  "PatStatus",
  "HmPhone",
  "WkPhone",
  "WirelessPhone",
]);
const rowKey = (row: PatientRow) => row.PatNum;

const textFields = [
  ["LName", "Last Name"],
  ["FName", "First Name"],
  ["Phone", "Phone (any)"],
  ["Address", "Address"],
  ["City", "City"],
  ["State", "State"],
  ["SSN", "SSN"],
  ["ChartNumber", "Chart Number"],
  ["SubscriberID", "Subscriber ID"],
  ["Email", "Email"],
  ["ClaimNumber", "Claim Number"],
] as const;
const checks = [
  ["GuarantorsOnly", "Guarantors Only"],
  ["IncludeInactive", "Show Inactive Patients"],
  ["IncludeArchived", "Show Archived/Deceased"],
] as const;

export default function SelectPatientPanel({ onSelect, onlyAsks = false }: SelectPatientProps) {
  const today = useToday();
  const { close } = useSidePanel();
  const { PatNum, recent, select } = usePatient();
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const adding = { ...useAdding(), ...missing("PatientEdit") };
  const [text, setText] = useState("");
  const [more, setMore] = useState<Wanted>({});
  const [hasMoreFields, setMoreFields] = useState(false);
  const [limit, setLimit] = useState(page);
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const [chosen, setChosen] = useState<ReadonlySet<Key> | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /** Enter was pressed before the answer was there. */
  const isWaiting = useRef(false);
  useEffect(() => field.current?.focus(), []);

  const sorting = arrangement.sorting && sortable.has(arrangement.sorting.column) ? arrangement.sorting : null;
  const searches = useMemo(() => {
    const extra = Object.fromEntries(
      Object.entries(more).filter(([, value]) => value !== "" && value !== null && value !== false),
    ) as Wanted;
    const sort: Wanted = sorting
      ? { Sort: sorting.column as NonNullable<Wanted["Sort"]>, SortDescending: sorting.isDown }
      : {};
    const own = searchesFor(text, today);
    // A tick alone is no search: it would be everybody.
    const hasWords = Object.keys(extra).some((name) => !checks.some(([check]) => check === name));
    if (own.length === 0) return hasWords ? [{ ...extra, ...sort }] : [];
    return own.map((search) => ({ ...search, ...extra, ...sort }));
  }, [text, more, sorting, today]);
  const settled = useSettled(searches);
  const found = usePatientSearch(settled, limit);

  const isSearching = searches.length > 0;
  /** What the list shows belongs to what is typed. Before that, Enter opens nobody: it could be the wrong patient. */
  const isCurrent = settled === searches && !found.isFetching && !found.isPlaceholderData;
  const before = usePatients(isSearching ? [] : [...(PatNum === null ? [] : [PatNum]), ...recent]);
  const rows = isSearching ? (found.data?.rows ?? []) : (before.rows ?? []);
  const first = rows[0]?.PatNum;
  const selected = useMemo(
    () =>
      chosen && rows.some((row) => chosen.has(row.PatNum)) ? chosen : new Set<Key>(first === undefined ? [] : [first]),
    [chosen, rows, first],
  );

  const choose = (row: PatientRow | undefined) => {
    if (!row || row.MayOpen === false) return;
    close();
    if (onlyAsks) onSelect?.(row.PatNum);
    else void select(row.PatNum).then(() => onSelect?.(row.PatNum));
  };
  const row = rows.find((one) => selected.has(one.PatNum));
  const choosing = useRef(choose);
  choosing.current = choose;
  useEffect(() => {
    if (!isWaiting.current || !isCurrent) return;
    isWaiting.current = false;
    // Only when it can't be anybody else. Otherwise the list is there now, and the next Enter takes what is marked.
    if (rows.length === 1) choosing.current(rows[0]);
  }, [isCurrent, rows]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (isSearching && !isCurrent) isWaiting.current = true;
      else choose(row);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const at = rows.findIndex((one) => selected.has(one.PatNum));
      const next = rows[Math.max(0, Math.min(at + (event.key === "ArrowDown" ? 1 : -1), rows.length - 1))];
      if (next) setChosen(new Set([next.PatNum]));
    }
  };
  const type = (next: string) => {
    setText(next);
    setChosen(null);
    setLimit(page);
    isWaiting.current = false;
  };
  const change = (next: Wanted) => {
    setMore({ ...more, ...next });
    setChosen(null);
    setLimit(page);
  };

  const trouble = found.error && isSearching ? troubleOf(found.error) : undefined;
  return (
    <Panel
      title="Select Patient"
      isWide
      onClose={close}
      message={
        trouble ? (
          <Bar kind="danger">
            <strong>{trouble.title}.</strong> {trouble.text}
          </Bar>
        ) : (
          row?.MayOpen === false && <Bar kind="warning">{notOpen}</Bar>
        )
      }
      buttons={
        <>
          {!onlyAsks && (
            <>
              <Button
                onPress={() => void openPanel("patient-edit", { isNew: true, ...newPatientFrom(text, more, today) })}
                {...adding}
              >
                Add Pt
              </Button>
              <Button
                onPress={() => beginFamily(router.history, newPatientFrom(text, more, today))}
                {...adding}
                {...(!placeAt(addFamily) && { why: "Not here yet: add families in the Windows app." })}
              >
                Add Many
              </Button>
            </>
          )}
          <span className={styles.space} />
          <Button
            kind="primary"
            why={row ? undefined : "No patient is marked in the list."}
            onPress={() => choose(row)}
          >
            Select
          </Button>
        </>
      }
    >
      <div className={styles.search}>
        <TextField
          ref={field}
          label="Name, birth date, phone, or number"
          type="search"
          value={text}
          onChange={type}
          onKeyDown={onKeyDown}
        />
        <Button
          kind="subtle"
          icon={hasMoreFields ? "up" : "down"}
          aria={{ "aria-expanded": hasMoreFields }}
          onPress={() => setMoreFields(!hasMoreFields)}
        >
          More fields
        </Button>
      </div>
      {hasMoreFields && (
        // biome-ignore lint/a11y/noStaticElementInteractions: the keys of the fields in it
        <div className={styles.more} onKeyDown={onKeyDown}>
          <Fields>
            {textFields.slice(0, 6).map(([name, label]) => (
              <TextField
                key={name}
                label={label}
                value={more[name] ?? ""}
                onChange={(value) => change({ [name]: value })}
              />
            ))}
          </Fields>
          <Fields>
            <DateField
              label="Birthdate"
              value={more.Birthdate ?? null}
              onChange={ifRead((Birthdate) => change({ Birthdate }))}
            />
            {textFields.slice(6).map(([name, label]) => (
              <TextField
                key={name}
                label={label}
                value={more[name] ?? ""}
                onChange={(value) => change({ [name]: value })}
              />
            ))}
          </Fields>
          <div className={styles.checks}>
            {checks.map(([name, label]) => (
              <CheckField
                key={name}
                label={label}
                checked={more[name] ?? false}
                onChange={(value) => change({ [name]: value })}
              />
            ))}
          </div>
        </div>
      )}
      <p role="status" className={styles.count}>
        {isSearching
          ? isCurrent
            ? `${rows.length}${found.data?.hasMore ? " or more" : ""} found`
            : "Searching"
          : rows.length > 0
            ? "The last patients"
            : "Type a part of the last name to begin."}
      </p>
      <div className={styles.list}>
        <Grid
          label="Patients"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selected={selected}
          onSelect={setChosen}
          onOpen={choose}
          arrangement={arrangement}
          onArrange={setArrangement}
          isSortedOutside={isSearching && sorting !== null}
          rowLook={(one) => (one.PatStatus === "Patient" ? undefined : { ink: "#5c5c5c" })}
          empty={isSearching ? (isCurrent ? "Nobody fits. Fewer letters find more." : " ") : " "}
        />
      </div>
      {isSearching && found.data?.hasMore && (
        <Button kind="subtle" onPress={() => setLimit(limit + page)}>
          {`Next ${page}`}
        </Button>
      )}
    </Panel>
  );
}
