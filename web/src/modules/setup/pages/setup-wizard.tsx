// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup Wizard (FormSetupWizard.cs, FormSetupWizardProgress.cs): what a practice sets up first, and whether each is done. A step shows the page
// itself, so nothing is entered differently here.
import { type ComponentType, useEffect, useMemo, useState } from "react";
import { ask } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { Meter, Status } from "../../../ui/Mark";
import { Failed, Loading } from "../../../ui/States";
import { categories } from "../categories";
import { Clinics } from "../clinics/Clinics";
import { addressOf } from "../definitions";
import { Schedules } from "../fee-schedules/Schedules";
import { Employees } from "../lists/Employees";
import { Operatories } from "../Operatories";
import { Practice } from "../practice/Practice";
import { Providers } from "../providers/Providers";
import setup from "../Setup.module.css";
import { SetupFrame } from "../SetupFrame";
import { definitions, type Employee, type Seen, type Step, stateOf, stepsOf, unfinished } from "../wizard/steps";
import styles from "../wizard/Wizard.module.css";

const parts: Partial<Record<Step["name"], ComponentType>> = {
  Providers,
  Employees,
  "Fee Schedules": Schedules,
  Clinics,
  Operatories,
  "Practice Info": Practice,
  Definitions,
  "Basic Features": Features,
};

export default function SetupWizard() {
  const { lists, error, refetch } = useLists("Providers", "Clinics", "Operatories", "FeeScheds", "Prefs", "Defs");
  const { may, missing } = useRights();
  const [{ step: now }, setAddress] = useAddress();
  const employees = useApi(
    "listEmployees",
    { Query: { Limit: 1000 } },
    { isOn: may("SetupWizard"), old: { types: ["employee.*"] } },
  );
  const empty = useEmpty(lists?.FeeScheds);
  const trouble = error ? troubleOf(error) : null;
  const seen: Seen | undefined = lists && {
    known: lists,
    employees: (employees.data?.data.Items as readonly Employee[] | undefined) ?? null,
    empty,
  };
  const steps = lists ? stepsOf(lists) : [];
  const at = steps.findIndex(({ key }) => key === now);
  const step = steps[at];
  const go = (to: number) => setAddress({ step: steps[to]?.key });
  const allowed = missing("SetupWizard");
  if (!seen)
    return (
      <SetupFrame>
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </SetupFrame>
    );
  if (!step || !may("SetupWizard"))
    return (
      <SetupFrame>
        <Overview seen={seen} steps={steps} allowed={allowed} onOpen={go} />
      </SetupFrame>
    );
  const side = (
    <nav aria-label="Steps of the wizard" className={setup.side}>
      <h2>Setup Wizard</h2>
      <ol className={styles.steps}>
        {steps.map((one, place) => (
          <li key={one.key}>
            <button
              type="button"
              className={setup.entry}
              aria-current={one === step ? "step" : undefined}
              onClick={() => go(place)}
            >
              <Place state={stateOf(one, seen)?.status} number={place + 1} />
              {one.name}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
  return (
    <SetupFrame side={side}>
      <One key={step.key} step={step} at={at} count={steps.length} seen={seen} onGo={go} />
    </SetupFrame>
  );
}

const Place = ({ state, number }: { state: string | undefined; number: number }) =>
  state === "OK" ? <Icon name="check" /> : <span className={styles.number}>{number}</span>;

/** The first fee schedule without a fee: one after the other is asked for, and no more once one is found. */
function useEmpty(scheds: Seen["known"]["FeeScheds"] | undefined): string | null | undefined {
  const [empty, setEmpty] = useState<string | null>();
  const visible = useMemo(() => scheds?.filter(({ IsHidden }) => !IsHidden), [scheds]);
  useEffect(() => {
    if (!visible) return;
    const stop = new AbortController();
    const look = async () => {
      for (const { FeeSchedNum, Description } of visible) {
        const Query = { FeeSched: FeeSchedNum, Limit: 1 };
        const { data } = await ask("listFees", { Query }, { signal: stop.signal });
        if (stop.signal.aborted) return;
        if (!data.Items?.length) return setEmpty(Description);
      }
      setEmpty(null);
    };
    // Without an answer the list says that it isn't known.
    look().catch(() => {});
    return () => stop.abort();
  }, [visible]);
  return empty;
}

const kinds = { "Needs Input": "attention", OK: "good", Optional: "plain" } as const;

function Overview({
  seen,
  steps,
  allowed,
  onOpen,
}: {
  seen: Seen;
  steps: readonly Step[];
  allowed: ReturnType<ReturnType<typeof useRights>["missing"]>;
  onOpen: (at: number) => void;
}) {
  const { may, missing } = useRights();
  const states = steps.map((one) => stateOf(one, seen));
  const open = states.filter((one) => one?.status === "Needs Input").length;
  const closed = steps.filter(({ needs }) => needs && !may(needs));
  return (
    <>
      <Card
        title="Setup Wizard"
        actions={
          <Button kind="primary" {...allowed} onPress={() => onOpen(0)}>
            Set Up All
          </Button>
        }
      >
        <p className={setup.quiet}>Setup &gt; Setup Wizard</p>
        <Meter
          label={
            open > 0 ? "Set Up All leads through all of them. You can stop and go on later." : "Nothing is missing."
          }
          text={`${steps.length - open} of ${steps.length} need nothing more`}
          value={steps.length - open}
          max={steps.length}
        />
        {closed.length > 0 && (
          <p className={setup.quiet}>{`You may not change ${closed.map(({ name }) => name).join(", ")}.`}</p>
        )}
      </Card>
      <Card title="Setup Items">
        <table className={`${setup.list} ${styles.items}`}>
          <thead>
            <tr>
              <th scope="col">Setup Item</th>
              <th scope="col">Status</th>
              <th scope="col">About it</th>
              <th scope="col">Way to it</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((one, at) => {
              const state = states[at];
              return (
                <tr key={one.key}>
                  <th scope="row">{one.name}</th>
                  <td>{state ? <Status kind={kinds[state.status]}>{state.status}</Status> : "Not known"}</td>
                  <td>{state?.text}</td>
                  <td>
                    <Button
                      {...allowed}
                      {...(one.needs && missing(one.needs))}
                      aria={{ "aria-label": `Set up ${one.name}` }}
                      onPress={() => onOpen(at)}
                    >
                      {state?.status === "Needs Input" ? "Set up" : "Open"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function One({
  step,
  at,
  count,
  seen,
  onGo,
}: {
  step: Step;
  at: number;
  count: number;
  seen: Seen;
  /** Past the last one: back to the list. */
  onGo: (at: number) => void;
}) {
  const { may, missing } = useRights();
  const [isAsked, setAsked] = useState(false);
  const Part = parts[step.name];
  const isClosed = step.needs !== undefined && !may(step.needs);
  const missed = isClosed ? [] : unfinished(step, seen);
  const word = at + 1 < count ? "Next" : "Finish";
  return (
    <>
      <Card title={`${step.name} Setup`}>
        <p className={setup.quiet}>{`Step ${at + 1} of ${count}`}</p>
        <p>{step.about}</p>
        {isAsked && missed.length > 0 && (
          <div role="alert">
            <p>You have not finished setting this section up yet. Skip goes on without it.</p>
            <ul>
              {missed.slice(0, 10).map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
          </div>
        )}
        <div className={setup.line}>
          <Button kind="primary" onPress={() => (missed.length > 0 ? setAsked(true) : onGo(at + 1))}>
            {word}
          </Button>
          <Button {...(at === 0 && { why: "This is the first one" })} onPress={() => onGo(at - 1)}>
            Back
          </Button>
          <Button onPress={() => onGo(at + 1)}>Skip</Button>
          <span className={styles.end}>
            <Button onPress={() => onGo(-1)}>Stop for now</Button>
          </span>
        </div>
      </Card>
      {isClosed ? (
        <Card title={step.name}>
          <p>Not for you to change: it needs a permission that you don't have.</p>
          <Button {...(step.needs && missing(step.needs))} onPress={() => {}}>
            Change
          </Button>
        </Card>
      ) : (
        Part && <Part />
      )}
    </>
  );
}

function Features() {
  return (
    <Card title="Show Features">
      <p>
        Insurance, capitation, Medicaid, medical insurance, clinics, the Chart and more are turned on and off in{" "}
        <Link to="/setup/advanced/show-features">Show Features</Link>.
      </p>
    </Card>
  );
}

function Definitions() {
  const some = categories.filter(({ category }) => definitions.includes(category));
  return (
    <Card title="Definitions">
      <ul className={setup.found}>
        {some
          .toSorted((one, other) => one.name.localeCompare(other.name))
          .map((one) => (
            <li key={one.category}>
              <div>
                <Link to={addressOf(one)}>{one.name}</Link>
                <p className={setup.quiet}>{one.help.split("\n", 1)[0]}</p>
              </div>
            </li>
          ))}
      </ul>
    </Card>
  );
}
