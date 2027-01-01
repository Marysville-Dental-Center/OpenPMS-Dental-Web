// SPDX-License-Identifier: AGPL-3.0-or-later
// Lights, sending and the history, as one: in the panel, and in two cards on Manage (docs/pages/messages.md).
import { type ReactNode, useState } from "react";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Card } from "../../../ui/Card";
import { Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { daysOf, Filters, History, usualFilter } from "./History";
import { Lights } from "./Lights";
import styles from "./Messages.module.css";
import { Send } from "./Send";
import { type Messages, useMessages } from "./useMessages";

function useParts() {
  const [filter, setFilter] = useState(usualFilter);
  const of = useMessages(daysOf(filter) ?? null);
  return {
    of,
    filters: <Filters {...{ of, filter }} onChange={setFilter} />,
    history: <History {...{ of, filter }} />,
  };
}

function Unless({ of, children }: { of: Messages; children: ReactNode }) {
  if (of.isThere) return children;
  if (!of.error) return <Loading />;
  const { title, text, request } = troubleOf(of.error);
  return (
    <Failed title={title} request={request} onRetry={of.retry}>
      <p>{text}</p>
    </Failed>
  );
}
const Trouble = ({ of }: { of: Messages }) =>
  of.trouble && (
    <Bar kind="danger" onClose={of.clearTrouble}>
      {of.trouble}
    </Bar>
  );

/** In the panel. */
export function Messaging() {
  const { of, filters, history } = useParts();
  return (
    <Unless of={of}>
      <div className={styles.parts}>
        <Trouble of={of} />
        <Lights of={of} />
        <Section title="Send">
          <Send of={of} />
        </Section>
        <Section title="Message History">
          {filters}
          {history}
        </Section>
      </div>
    </Unless>
  );
}

/** On Manage. */
export function MessagingCards() {
  const { of, filters, history } = useParts();
  return (
    <>
      <Card title="Messaging" icon="chat">
        <Unless of={of}>
          <Trouble of={of} />
          <Lights of={of} />
          <Send of={of} />
        </Unless>
      </Card>
      <Card title="Message History" icon="chat">
        <Unless of={of}>
          {filters}
          {history}
        </Unless>
      </Card>
    </>
  );
}
