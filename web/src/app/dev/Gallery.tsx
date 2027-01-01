// SPDX-License-Identifier: AGPL-3.0-or-later
// All shared parts on one page, with invented data: /dev/parts of the development server. It isn't in what a practice gets.
import { type ReactNode, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { AskProvider, useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { MoneyField } from "../../ui/MoneyField";
import { Panel, Section } from "../../ui/Panel";
import { Empty, Failed, Loading } from "../../ui/States";
import styles from "./Gallery.module.css";

export function Gallery() {
  return (
    <AskProvider>
      <div className={styles.screen}>
        <main className={styles.page}>
          <h1>Shared parts</h1>
          <Bars />
          <Buttons />
          <Group title="States">
            <Loading />
            <Empty title="No appointments on this day">
              <p>Choose another day, or another view.</p>
            </Empty>
            <Failed title="Open PMS can't reach its server" request="81f3c0" onRetry={() => {}}>
              <p>What you typed is still here. Nothing can be saved until the server answers.</p>
            </Failed>
          </Group>
        </main>
        <Payment />
      </div>
    </AskProvider>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Bars() {
  return (
    <Group title="Bars">
      <Bar kind="info" actions={<Button>Reload</Button>} onClose={() => {}}>
        A new version is ready.
      </Bar>
      <Bar kind="done" actions={<Button icon="undo">Undo</Button>}>
        Status set to Arrived.
      </Bar>
      <Bar kind="warning">Changes may not show. Trying again in 5 seconds.</Bar>
      <Bar kind="danger">The save was refused: the appointment was changed by someone else at 10:42 AM.</Bar>
    </Group>
  );
}

function Buttons() {
  const ask = useAsk();
  const [isDay, setDay] = useState(true);
  return (
    <Group title="Buttons and menus">
      <div className={styles.row}>
        <Button kind="primary">Save</Button>
        <Button>Cancel</Button>
        <Button
          kind="danger"
          icon="delete"
          onPress={() =>
            void ask({ title: "Delete this note?", text: "It can't be brought back.", yes: "Delete", isDanger: true })
          }
        >
          Delete
        </Button>
        <Button needs="Appointment Move">Move</Button>
        <Button why="This payment is older than 7 days.">Edit</Button>
        <Button busy>Saving</Button>
      </div>
      <div className={styles.row}>
        <Button kind="subtle" icon="left" iconOnly>
          Day back
        </Button>
        <Button kind="subtle">Today</Button>
        <Button kind="subtle" icon="right" iconOnly>
          Day ahead
        </Button>
        <Button pressed={isDay} onPress={() => setDay(true)}>
          Day
        </Button>
        <Button pressed={!isDay} onPress={() => setDay(false)}>
          Week
        </Button>
        <MenuButton
          icon="print"
          entries={[
            { text: "Statement", onSelect: () => {}, keys: "Ctrl+Alt+S" },
            { text: "Walkout", onSelect: () => {}, isChecked: true },
            { text: "Receipt", onSelect: () => {} },
            "line",
            { text: "Refund", onSelect: () => {}, needs: "Payment Edit" },
            { text: "Delete", onSelect: () => {}, icon: "delete", isDanger: true },
          ]}
        >
          Statement
        </MenuButton>
      </div>
    </Group>
  );
}

function Payment() {
  const [amount, setAmount] = useState<number | null>(8600);
  const [day, setDay] = useState<string | null>("2027-01-12");
  const [type, setType] = useState<number | null>(1);
  const [note, setNote] = useState("");
  const [number, setNumber] = useState("1042");
  return (
    <Panel
      title="Payment"
      about="Sample, Anna, balance 86.00"
      message={<Bar kind="warning">This day is closed for payments after 6:00 PM.</Bar>}
      buttons={<Button>Print receipt</Button>}
      isUnsaved
      onSave={() => Promise.resolve(true)}
      onOpenAsPage={() => {}}
      onClose={() => {}}
    >
      <Section title="Payment">
        <Fields>
          <DateField label="Date" value={day} onChange={setDay} required />
          <ChoiceField
            label="Type"
            value={type}
            onChange={setType}
            choices={[
              { value: 1, text: "Check" },
              { value: 2, text: "Cash" },
              { value: 3, text: "Credit Card" },
            ]}
          />
          <MoneyField label="Amount" value={amount} min={1} onChange={setAmount} required />
          <TextField label="Check number" value={number} onChange={setNumber} letters={12} />
          <TextField label="Entered by" value="Jordan" onChange={() => {}} readOnly letters={12} />
          <NoteField label="Note" value={note} onChange={setNote} rows={3} hint="Shown on the receipt" />
        </Fields>
        <CheckField label="Print a receipt" checked onChange={() => {}} />
      </Section>
      <Section title="What it pays" actions={<Button kind="subtle">Change</Button>}>
        <p>86.00 from November 3, 2026</p>
      </Section>
    </Panel>
  );
}
