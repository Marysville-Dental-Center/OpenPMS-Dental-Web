// SPDX-License-Identifier: AGPL-3.0-or-later
// About: which version, whether everything is there, how fast it is, what this page asked, and the licenses (FormAbout, FormTestLatency,
// FormUpdateHistory, FormLicense; the Payload Monitor and the Query Monitor).
import { Fragment, useState } from "react";
import { ask as readNow } from "../../api/client";
import { useApi } from "../../app/data";
import { keep } from "../../app/exports";
import { Link } from "../../app/Link";
import { licenses } from "../../app/licenses";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { Card, Facts, PageHead } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import styles from "./Me.module.css";
import { type Measured, summed, timesOf } from "./requests";

const words = {
  Ok: "All works",
  Degraded: "Most works",
  Down: "Something is down",
  Disabled: "Not in use",
} as const;
/** A name of the API for a person: "fileStore" is "File store". */
const named = (name: string): string => {
  const text = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const kilobytes = (bytes: number): string => (bytes > 0 ? `${(bytes / 1024).toFixed(1)} KB` : "");
const columns: readonly Column<Measured>[] = [
  { id: "name", head: "Operation", width: 220, grow: 1, text: ({ name }) => name },
  {
    id: "count",
    head: "Times",
    width: 64,
    align: "right",
    text: ({ count }) => String(count),
    sortBy: (one) => one.count,
  },
  {
    id: "average",
    head: "On average",
    width: 92,
    align: "right",
    text: ({ average }) => `${average} ms`,
    sortBy: (one) => one.average,
  },
  {
    id: "longest",
    head: "Longest",
    width: 84,
    align: "right",
    text: ({ longest }) => `${longest} ms`,
    sortBy: (one) => one.longest,
  },
  {
    id: "size",
    head: "Size",
    width: 84,
    align: "right",
    text: ({ size }) => kilobytes(size),
    sortBy: (one) => one.size,
  },
];
const measuredNow = () => summed(performance.getEntriesByType("resource") as PerformanceResourceTiming[]);

export function AboutPage() {
  const { session } = useSession();
  const capabilities = useApi("getCapabilities", {}).data?.data;
  const health = useApi("getHealth", {}, { old: { types: [] } });
  const { lists } = useLists("UpdateHistories");
  const tell = useTell();
  const updates = [...(lists?.UpdateHistories ?? [])].sort((one, other) =>
    (other.DateTimeUpdated ?? "").localeCompare(one.DateTimeUpdated ?? ""),
  );
  const [showsAll, setShowsAll] = useState(false);
  const state = health.data?.data;
  const facts = [
    { name: "This web app", value: session.Version },
    {
      name: "API",
      value: capabilities && `${capabilities.ApiVersion}, ${capabilities.Implementation} ${capabilities.Version}`,
    },
    { name: "Database", value: capabilities?.SchemaVersion && `Version ${capabilities.SchemaVersion}` },
    {
      name: "Windows app",
      value: updates[0] && `${updates[0].ProgramVersion}, since ${shortDate(updates[0].DateTimeUpdated?.slice(0, 10))}`,
    },
    { name: "This computer", value: session.Workstation.Name },
    { name: "Helper", value: session.Workstation.HasHelper ? "Connected" : "None" },
  ];
  /** Versions and numbers only: nobody's name, no number of a patient, no address. */
  const support = () =>
    [
      ...facts
        .filter(({ name, value }) => value && name !== "This computer")
        .map(({ name, value }) => `${name}: ${value}`),
      `Browser: ${navigator.userAgent}`,
      ...(state ? [`Server: ${state.Status}`, ...state.Dependencies.map((one) => `  ${one.Name}: ${one.Status}`)] : []),
      "",
      "Operation, times, average ms, longest ms, bytes",
      ...measuredNow().map((one) => [one.name, one.count, one.average, one.longest, one.size].join(", ")),
      "",
    ].join("\r\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(support());
      tell({ kind: "done", text: "Copied: versions and times, and nothing of a patient." });
    } catch {
      tell({ kind: "danger", text: "The browser didn't let it copy. Save it as a file instead." });
    }
  };
  return (
    <div className={styles.page}>
      <PageHead title="About" actions={<Button onPress={() => void copy()}>Copy for support</Button>} />
      <div className={styles.column}>
        <Card
          title="Open PMS - Dental"
          actions={
            updates.length > 1 && (
              <Button onPress={() => setShowsAll(!showsAll)}>
                {showsAll ? "Hide earlier versions" : "Earlier versions"}
              </Button>
            )
          }
        >
          <Facts facts={facts} />
          {showsAll && (
            <Facts
              facts={updates.map((one, at) => ({
                name: one.ProgramVersion || `Update ${at + 1}`,
                value: shortDate(one.DateTimeUpdated?.slice(0, 10)),
              }))}
            />
          )}
          <p className={styles.quiet}>
            Updates are installed by whoever looks after the server. Printers, scanners and the helper are in{" "}
            <Link to="/setup/this-computer">This computer</Link>.
          </p>
        </Card>
        {state && (
          <Card title="Is everything there?">
            <Facts
              facts={[
                { name: "Server", value: words[state.Status] },
                ...state.Dependencies.map((one) => ({ name: named(one.Name), value: words[one.Status] })),
              ]}
            />
          </Card>
        )}
        <Speed />
        <Support text={support} />
        <Licenses />
      </div>
    </div>
  );
}

/** Test Latency: one small question several times, and a larger one. */
function Speed() {
  const [count, setCount] = useState("10");
  const [isMeasuring, setMeasuring] = useState(false);
  const [result, setResult] = useState<(ReturnType<typeof timesOf> & { larger: number }) | null>(null);
  const [trouble, setTrouble] = useState("");
  const many = /^\d{1,4}$/.test(count.trim()) ? Number(count) : 0;
  const isRight = many >= 1 && many <= 1000;
  const time = async (question: () => Promise<unknown>) => {
    const begin = performance.now();
    await question();
    return performance.now() - begin;
  };
  const measure = async () => {
    setTrouble("");
    setMeasuring(true);
    try {
      const small = () => readNow("getHealth", {}, { background: true });
      const times: number[] = [];
      for (let at = 0; at < many; at++) times.push(await time(small));
      const large = await time(() =>
        readNow("getReferenceData", { Query: { Lists: ["Prefs", "Defs"] } }, { background: true }),
      );
      const sum = timesOf(times);
      // The round trip itself is in both, so it is taken off.
      setResult({ ...sum, larger: Math.max(0, Math.round(large - sum.average)) });
    } catch (error) {
      setTrouble(troubleOf(error).title);
    } finally {
      setMeasuring(false);
    }
  };
  return (
    <Card title="Speed">
      <div className={styles.stack}>
        <TextField
          label="Round trips"
          letters={4}
          inputMode="numeric"
          value={count}
          fault={isRight ? null : "From 1 to 1000"}
          onChange={setCount}
        />
        <Button
          busy={isMeasuring}
          why={isRight ? undefined : "Enter a number of round trips from 1 to 1000."}
          onPress={() => void measure()}
        >
          Measure now
        </Button>
        {trouble && <p role="alert">{trouble}</p>}
      </div>
      {result && (
        <div role="status">
          <Facts
            facts={[
              { name: "A small question, on average", value: `${result.average} ms` },
              { name: "Shortest", value: `${result.least} ms` },
              { name: "Longest", value: `${result.most} ms` },
              { name: "A larger answer, beyond that", value: `${result.larger} ms` },
            ]}
          />
        </div>
      )}
    </Card>
  );
}

/** It scrolls in itself, so the keyboard must reach it. */
const Text = ({ name, text }: { name: string; text: string }) => (
  // biome-ignore lint/a11y/noNoninteractiveTabindex: as above
  <section className={styles.text} tabIndex={0} aria-label={name}>
    {text}
  </section>
);

function Support({ text }: { text: () => string }) {
  const [rows, setRows] = useState<readonly Measured[] | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  return (
    <Card title="Support">
      <p className={styles.quiet}>
        What this page has asked the server since it was loaded, and how long it took. Only names of operations and
        numbers: nothing of a patient.
      </p>
      <div className={styles.stack}>
        <Button onPress={() => setRows(measuredNow())}>{rows ? "Read again" : "Requests of this page"}</Button>
        {rows && (
          <div className={styles.list}>
            <Grid
              label="Requests of this page"
              rows={rows}
              columns={columns}
              rowKey={(one) => one.name}
              empty="The browser has measured nothing."
            />
          </div>
        )}
        <Button onPress={() => setShown(shown === null ? text() : null)}>
          {shown === null ? "Measures for support" : "Hide the measures"}
        </Button>
        {shown !== null && (
          <>
            <Text name="Measures for support" text={shown} />
            <Button onPress={() => keep("OpenPMS-measures.txt", shown, "text/plain")}>Save as a file</Button>
          </>
        )}
      </div>
    </Card>
  );
}

const source = "https://github.com/Marysville-Dental-Center/OpenPMS-Dental-Web";
const texts = [
  ["What is taken over from others", "NOTICE"],
  ["GNU AGPL, version 3", "LICENSE"],
  ["GNU GPL, version 3", "LICENSE-GPL-3.0.txt"],
] as const;
type LicenseName = (typeof texts)[number][1];

function Licenses() {
  const [shown, setShown] = useState<{ name: LicenseName; text: string } | null>(null);
  const [trouble, setTrouble] = useState("");
  const show = async (name: LicenseName) => {
    setTrouble("");
    if (shown?.name === name) return setShown(null);
    try {
      setShown({ name, text: await licenses[name]() });
    } catch {
      setTrouble("The text couldn't be read. Try again.");
    }
  };
  return (
    <Card title="Licenses">
      <p>
        © 2026 and later years, Open PMS - Dental contributors. Open PMS - Dental for the web is free software under the
        GNU AGPL, version 3 or later.
      </p>
      <p>
        Open PMS - Dental is a fork of Open Dental, © Open Dental Software, Inc. and contributors. It is not affiliated
        with or endorsed by Open Dental Software, Inc.
      </p>
      <p>All CDT codes are copyrighted by the ADA.</p>
      <div className={styles.stack}>
        <a href={source} target="_blank" rel="noreferrer">
          Source code
        </a>
        {texts.map(([title, name]) => (
          <Fragment key={name}>
            <Button onPress={() => void show(name)}>{shown?.name === name ? `Hide: ${title}` : title}</Button>
            {shown?.name === name && <Text name={title} text={shown.text} />}
          </Fragment>
        ))}
        {trouble && <p role="alert">{trouble}</p>}
      </div>
    </Card>
  );
}
