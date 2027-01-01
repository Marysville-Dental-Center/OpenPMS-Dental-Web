// SPDX-License-Identifier: AGPL-3.0-or-later
// Alerts: all in one list, in its five parts by what there is to do (FormAlerts; docs/pages/alerts.md).
import { useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { CheckField, ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import styles from "./Alerts.module.css";
import { isMine, type Line, readText } from "./alerts";
import type { Tab } from "./target";
import { useAlertClinic, useAlerts, useForWhom, useWhen } from "./useAlerts";
import { useDoing } from "./useDoing";

const tabs: readonly { value: Tab | "all"; name: string }[] = [
  { value: "all", name: "All" },
  { value: "claims", name: "Claims" },
  { value: "patients", name: "Patients and appointments" },
  { value: "setup", name: "Setup" },
  { value: "system", name: "Jobs and system" },
];
const keyOf = ({ key }: Line) => key;
const noteOf = ({ about }: Line) => about || undefined;
const nobody: ReadonlySet<Key> = new Set();

export function AlertsPage() {
  const [address, setAddress] = useAddress();
  const { lines, isThere, error, lacks, refetch } = useAlerts();
  const me = useApi("getAuthMe", {}).data?.data.User;
  const when = useWhen();
  const forWhom = useForWhom();
  const doing = useDoing(refetch);
  const clinic = useAlertClinic();
  const clinics = useClinics(useLists("Clinics", "Prefs").lists);
  const [selected, setSelected] = useState(nobody);
  const tab = tabs.find(({ value }) => value === address.tab)?.value ?? "all";
  const own = { UserNum: me?.UserNum ?? 0, ProvNum: me?.ProvNum ?? null };
  const all = address.mine ? lines.filter((one) => isMine(one, own)) : lines;
  const rows = tab === "all" ? all : all.filter((one) => one.tab === tab);

  // The bell leads here with one that opens nothing else.
  const asked = address.alert;
  const isOpened = useRef("");
  useEffect(() => {
    const one = lines.find(({ key }) => key === asked);
    if (!one || isOpened.current === asked) return;
    isOpened.current = one.key;
    setSelected(new Set([one.key]));
    doing.details(one);
  });

  // The columns stay the same, so that not every row is drawn anew; what a button does goes by the latest.
  const latest = useRef(doing);
  latest.current = doing;
  const columns = useMemo<readonly Column<Line>[]>(
    () => [
      { id: "number", head: "Alert #", width: 76, text: keyOf },
      {
        id: "read",
        head: "Read",
        width: 120,
        text: readText,
        show: (one) => <Status kind={one.isDanger ? "danger" : one.isNew ? "accent" : "plain"}>{readText(one)}</Status>,
      },
      { id: "from", head: "From", width: 88, text: ({ from }) => from },
      { id: "for", head: "For", width: 110, text: (one) => forWhom(one) },
      {
        id: "what",
        head: "What",
        width: 260,
        grow: 1,
        isWrapped: true,
        text: ({ title }) => title,
        look: ({ isNew }) => (isNew ? { isBold: true } : undefined),
      },
      {
        id: "when",
        head: "When",
        width: 150,
        text: ({ at }) => when(at),
        sortBy: ({ at }) => (at ? Date.parse(at) : 0),
      },
      {
        id: "open",
        head: "Open",
        width: 84,
        text: ({ target }) => target?.name ?? "",
        show: (one) =>
          one.target && (
            <Button
              aria={{ "aria-label": `Open, ${one.title}` }}
              onPress={() => latest.current.of([one]).open.onPress()}
            >
              Open
            </Button>
          ),
        hint: ({ target }) => target?.name,
      },
    ],
    [when, forWhom],
  );
  const menu = (some: readonly Line[]) => {
    const ways = doing.of(some);
    const [one] = some;
    const entry = (text: string, { onPress, needs, why }: (typeof ways)["open"]) => ({
      text,
      onSelect: onPress,
      needs,
      why,
    });
    return [
      entry("Open", ways.open),
      ...(one && some.length === 1 ? [{ text: "View Details", onSelect: () => doing.details(one) }] : []),
      "line" as const,
      entry("Acknowledge", ways.acknowledge),
      entry("Resolve", ways.resolve),
      entry("Mark Read", ways.markRead),
      { ...entry("Delete", ways.remove), isDanger: true },
    ];
  };
  const trouble = error ? troubleOf(error) : null;
  return (
    <div className={styles.page}>
      <PageHead
        title="Alerts"
        actions={
          <>
            {clinics?.isOn && clinics.choices().length > 0 && (
              <ChoiceField
                label="Clinic"
                labelHidden
                value={clinic ?? 0}
                choices={[
                  ...(clinics.may(null) ? [{ value: 0, text: "No clinic" }] : []),
                  ...clinics.choices(clinic).filter((one) => !one.isHidden || one.value === clinic),
                ]}
                onChange={(num) => {
                  setSelected(nobody);
                  setAddress({ clinic: num ? String(num) : undefined });
                }}
              />
            )}
            <CheckField
              label="Mine"
              checked={Boolean(address.mine)}
              onChange={(isOn) => setAddress({ mine: isOn ? "1" : undefined })}
            />
            <Button
              busy={doing.isBusy}
              why={lines.some(({ isNew }) => isNew) ? undefined : "All are read."}
              onPress={() => void doing.readAll(lines)}
            >
              Mark all as read
            </Button>
          </>
        }
      >
        <Segments
          label="Which alerts"
          value={tab}
          segments={tabs.map(({ value, name }) => ({
            value,
            text: `${name} ${all.filter((one) => one.isNew && (value === "all" || one.tab === value)).length}`,
          }))}
          onChange={(value) => {
            setSelected(nobody);
            setAddress({ tab: value === "all" ? undefined : value });
          }}
        />
      </PageHead>
      {lacks.length > 0 && (
        <Bar kind="warning" actions={<Button onPress={() => void refetch()}>Retry</Button>}>
          {lacks.join(" ")}
        </Bar>
      )}
      {isThere ? (
        <div className={styles.grid}>
          <Grid
            label="Alerts"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            note={noteOf}
            noteFrom="what"
            selection="many"
            hasChecks
            selected={selected}
            onSelect={setSelected}
            onOpen={doing.details}
            menu={menu}
            actions={(some) => {
              const ways = doing.of(some);
              return (
                <>
                  <Button {...ways.acknowledge}>Acknowledge</Button>
                  <Button {...ways.markRead}>Mark Read</Button>
                  <Button kind="danger" {...ways.remove}>
                    Delete
                  </Button>
                </>
              );
            }}
            empty={address.mine ? "Nothing waits for you." : "There are no alerts."}
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
