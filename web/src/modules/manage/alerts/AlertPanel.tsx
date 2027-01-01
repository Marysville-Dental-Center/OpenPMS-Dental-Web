// SPDX-License-Identifier: AGPL-3.0-or-later
// View Details: all that an alert says, with the names of its records as links (FormAlerts.SetDetail, AlertList.GetNamedDetail).
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import type { Part } from "../../../app/recordNames";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { Nothing } from "../../../ui/States";
import styles from "./Alerts.module.css";
import { isProgram, isShared, type Line, readText } from "./alerts";
import { addressOf, keyText } from "./names";
import { useAlerts, useForWhom, useWhen } from "./useAlerts";
import { useDoing } from "./useDoing";

function Words({ parts }: { parts: readonly Part[] }) {
  return (
    <p className={styles.words}>
      {parts.map(({ text, of }, index) => {
        const address = of && addressOf(of);
        const key = `${index} ${text}`;
        return address ? (
          <Link key={key} to={address}>
            {text}
          </Link>
        ) : (
          <span key={key}>{text}</span>
        );
      })}
    </p>
  );
}

/** `of`: the alert's key. Somebody else may acknowledge it or take it away while it is open here. */
export function AlertPanel({ of, onClose }: { of: string; onClose: () => void }) {
  const { lines, refetch } = useAlerts();
  const one = lines.find(({ key }) => key === of);
  return one ? (
    <Details one={one} refetch={refetch} onClose={onClose} />
  ) : (
    <Panel title="Alert" onClose={onClose}>
      <Nothing>This alert isn't there any more.</Nothing>
    </Panel>
  );
}

function Details({ one, refetch, onClose }: { one: Line; refetch: () => Promise<void>; onClose: () => void }) {
  const doing = useDoing(refetch);
  const { lists } = useLists("Userods");
  const when = useWhen();
  const forWhom = useForWhom();
  const shown = new Set(one.detail.flatMap(({ of }) => (of ? [keyText(of)] : [])));
  // What it is about without saying so.
  const others = one.references.filter((each) => each.Name && !each.Withheld && !shown.has(keyText(each)));
  const numbers = one.references.map(({ Kind, Num }) => `${Kind} ${Num}`);
  const workflow = isProgram(one) ? null : one.of;
  const user = (num: number | null | undefined) => lists?.Userods.find(({ UserNum }) => UserNum === num)?.UserName;
  const facts = [
    { name: "Status", value: readText(one) },
    { name: "From", value: one.from },
    { name: "For", value: forWhom(one) || "Everybody" },
    { name: workflow && workflow.Occurrences > 1 ? "Last" : "When", value: when(one.at) },
    ...(workflow && workflow.Occurrences > 1
      ? [
          { name: "First", value: when(workflow.DateTimeRaised) },
          { name: "How often", value: `${workflow.Occurrences} times` },
        ]
      : []),
    ...(workflow?.DateTimeAcknowledged
      ? [
          {
            name: "Acknowledged",
            value: [when(workflow.DateTimeAcknowledged), user(workflow.AcknowledgedByUserNum)]
              .filter(Boolean)
              .join(", "),
          },
        ]
      : []),
    ...(workflow?.AcknowledgeNote ? [{ name: "Note", value: workflow.AcknowledgeNote }] : []),
    ...(workflow?.Source ? [{ name: "Raised by", value: workflow.Source }] : []),
    ...(workflow?.Code ? [{ name: "Code", value: workflow.Code }] : []),
    ...(numbers.length > 0 ? [{ name: "Numbers", value: numbers.join(", ") }] : []),
  ];
  const { open, acknowledge, resolve, markRead, remove } = doing.of([one]);
  return (
    <Panel
      title={one.title}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" {...open}>
            Open
          </Button>
          {isProgram(one) ? (
            <Button {...markRead}>Mark Read</Button>
          ) : (
            <>
              <Button {...acknowledge}>Acknowledge</Button>
              <Button {...resolve}>Resolve</Button>
            </>
          )}
          {isProgram(one) && (
            <Button kind="danger" {...remove}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <div className={styles.form}>
        {one.isDanger && <Mark kind="danger">{isProgram(one) ? "High severity" : "Error"}</Mark>}
        {one.detail.length > 0 && <Words parts={one.detail} />}
        {others.length > 0 && (
          <Section title="About">
            <ul className={styles.plain}>
              {others.map((each) => {
                const address = addressOf(each);
                return <li key={keyText(each)}>{address ? <Link to={address}>{each.Name}</Link> : each.Name}</li>;
              })}
            </ul>
          </Section>
        )}
        {one.target && <p>{`Open leads to: ${one.target.name}`}</p>}
        <Facts facts={facts} />
        {workflow && isShared(workflow) && <p>Acknowledging it acknowledges it for all whom it is for.</p>}
      </div>
    </Panel>
  );
}
