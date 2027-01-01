// SPDX-License-Identifier: AGPL-3.0-or-later
// All shared parts on one page, with invented data: /dev/parts of the development server. It isn't in what a practice gets.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card, Facts, PageHead } from "../../ui/Card";
import { ColorField } from "../../ui/ColorField";
import { DateField } from "../../ui/DateField";
import { AskProvider, useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { FindField } from "../../ui/FindField";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Icon, type IconName } from "../../ui/Icon";
import { lines as icons } from "../../ui/icons.data";
import { Face, Mark, Meter, Status, Tile } from "../../ui/Mark";
import { MenuButton, SplitButton } from "../../ui/Menu";
import { MoneyField } from "../../ui/MoneyField";
import { Panel, Section } from "../../ui/Panel";
import { PdfViewer } from "../../ui/PdfViewer";
import { PickField, PickManyField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { SignatureBox, type Stroke } from "../../ui/SignatureBox";
import { Empty, Failed, Loading } from "../../ui/States";
import { Tabs } from "../../ui/Tabs";
import { TimeField } from "../../ui/TimeField";
import { Composer } from "../AutoNote";
import { insertAt } from "../autoNotes";
import { HandFrame } from "../InHand";
import { useOpenPaper } from "../paper";
import { SignerForm } from "../Signer";
import styles from "./Gallery.module.css";
import { autoNoteLists } from "./invented";

export function Gallery() {
  const [isComposing, setComposing] = useState(false);
  const [words, setWords] = useState("");
  return (
    <AskProvider>
      <div className={styles.screen}>
        <main className={styles.page}>
          <h1>Shared parts</h1>
          <Bars />
          <Buttons />
          <Plan />
          <Cards />
          <Signing />
          <Group title="Auto note, beside the page">
            <NoteField label="Note" value={words} onChange={setWords} />
            <Button onPress={() => setComposing(true)}>Auto Note</Button>
          </Group>
          <Others />
          <Finding />
          <Paper />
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
        {isComposing ? (
          <Composer
            lists={autoNoteLists}
            procedures={["#14-Crown"]}
            onInsert={(more) => setWords(insertAt(words, more))}
            onClose={() => setComposing(false)}
          />
        ) : (
          <Payment />
        )}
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

function Signing() {
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  return (
    <Group title="A box to sign in">
      <div className={styles.half}>
        <SignatureBox label="Please Sign Here" strokes={strokes} onChange={setStrokes} />
        <SignatureBox
          label="Practice Sign Here"
          strokes={[]}
          onChange={() => {}}
          why="This signature box is restricted to providers, and you are not linked to a provider."
          actions={<Button>Change User</Button>}
        />
      </div>
    </Group>
  );
}

/** The sign-in of a second person, and what a patient holds. Here nobody is asked and nothing is covered. */
function Others() {
  const [isHanded, setHanded] = useState(false);
  return (
    <Group title="Somebody else at this computer">
      <div className={styles.half}>
        <SignerForm
          ways={{ Ways: ["Form"], IsNameTyped: true, Users: [] }}
          onSignIn={() => Promise.resolve()}
          onCancel={() => {}}
        />
        <div>
          <Button onPress={() => setHanded(true)}>Hand to patient</Button>
        </div>
      </div>
      {isHanded && <Handed onBack={() => setHanded(false)} />}
    </Group>
  );
}
function Handed({ onBack }: { onBack: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  return (
    <HandFrame
      box={box}
      title="Your treatment plan"
      practice="Example Dental Practice"
      about="Demo, Ines"
      onBack={onBack}
    >
      <p>What the patient is to read and to sign.</p>
    </HandFrame>
  );
}

const people = [
  { value: 912, text: "Demo, Ines", about: "3/14/1979 · #912" },
  { value: 911, text: "Demo, Jon", about: "8/22/1977 · #911" },
  { value: 440, text: "Model, Carla", about: "7/19/1974 · #440" },
];
function Finding() {
  const [value, setValue] = useState<number | null>(911);
  const [typed, setTyped] = useState("");
  const found = people.filter(({ text }) => text.toLowerCase().includes(typed.toLowerCase()));
  return (
    <Group title="A field that searches">
      <Fields>
        <FindField
          label="Responsible Party"
          value={value}
          text={people.find((one) => one.value === value)?.text ?? ""}
          found={found}
          search={{
            onType: setTyped,
            isCurrent: true,
            says: typed ? `${found.length} found` : "Type a name, birth date, phone, or number.",
            head: typed ? undefined : "Recent",
          }}
          canBeNone
          onChange={setValue}
        />
      </Fields>
    </Group>
  );
}

/** One page with two words on it. */
function madeUpPdf(): Blob {
  const words = "BT /F1 28 Tf 60 220 Td (Made-up paper) Tj ET";
  const parts = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${words.length}>>\nstream\n${words}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let text = "%PDF-1.4\n";
  const starts = parts.map((part, at) => {
    const start = text.length;
    text += `${at + 1} 0 obj\n${part}\nendobj\n`;
    return `${String(start).padStart(10, "0")} 00000 n \n`;
  });
  const table = text.length;
  text += `xref\n0 6\n0000000000 65535 f \n${starts.join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return new Blob([text]);
}
const paper = madeUpPdf();
function Paper() {
  const openPaper = useOpenPaper();
  return (
    <Group title="A PDF">
      <PdfViewer title="Made-up paper" file={paper} print={{}} save={{ name: "Paper.pdf" }} />
      <Button onPress={() => openPaper({ paper: { Deposit: 1 }, title: "Deposit slip", log: [] })}>
        One that the web server draws
      </Button>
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
        <SplitButton entries={[{ text: "Medical", onSelect: () => {} }]}>New Claim</SplitButton>
        <SplitButton kind="primary" entries={[{ text: "Refund", onSelect: () => {} }]}>
          Take payment
        </SplitButton>
      </div>
    </Group>
  );
}

interface Line {
  id: number;
  group: string;
  text: string;
  fee: string;
  often?: string;
}
const lines: readonly Line[] = [
  { id: 1, group: "1", text: "Made-up filling", fee: "180.00", often: "Once in 24 months.\nLast: May 4, 2025" },
  { id: 2, group: "1", text: "Made-up crown", fee: "900.00" },
  { id: -1, group: "", text: "Subtotal", fee: "1,080.00" },
  { id: 3, group: "2", text: "Another crown", fee: "900.00", often: "Once in 5 years" },
  { id: -2, group: "", text: "Subtotal", fee: "900.00" },
  { id: -3, group: "", text: "Total", fee: "1,980.00" },
];
const lineColumns: readonly Column<Line>[] = [
  { id: "group", head: "Priority", width: 70, text: (row) => row.group },
  { id: "text", head: "Description", width: 160, grow: 1, text: (row) => row.text },
  { id: "often", head: "Frequency", width: 90, text: (row) => (row.often ? "Later" : ""), hint: (row) => row.often },
  { id: "fee", head: "Fee", width: 80, align: "right", text: (row) => row.fee },
];
const lineKey = (row: Line) => row.id;
const isSum = (row: Line) => row.id < 0;

const plans = ["Active plan", "With a splint", "Crown option"].map((text, value) => ({ value, text }));
const views = ["Everybody", "Hygiene", "Doctors", "Mornings", "Evenings", "Saturday"].map((text) => ({
  value: text,
  text,
}));

const tabs = [
  { text: "Overview", icon: "overview", address: "/dev/overview" },
  { text: "Treatment Plan", icon: "treatmentPlan", address: "/dev/treatment-plan" },
  { text: "Forms", icon: "forms", address: "/dev/forms" },
] as const;

function Cards() {
  const [plan, setPlan] = useState(0);
  const [view, setView] = useState("Everybody");
  const [tab, setTab] = useState("/dev/treatment-plan");
  return (
    <Group title="Title row, segments, cards, marks">
      <PageHead title="Made-up plan" about="2 visits" actions={<Button kind="primary">Present and sign</Button>}>
        <Segments label="Plan" value={plan} segments={plans} onChange={setPlan} />
        <Segments label="View" value={view} segments={views} onChange={setView} />
      </PageHead>
      <Tabs label="Made-up record" tabs={tabs} now={tab} onGo={setTab} />
      <div className={styles.cards}>
        <Card title="Contact" icon="family" actions={<Button kind="link">Edit</Button>}>
          <Facts
            facts={[
              { name: "Phone", value: "555-0142" },
              { name: "Email", value: "sample@example.com" },
              { name: "Work phone", value: "" },
            ]}
          />
        </Card>
        <Card title="Benefits" icon="insurance">
          <Meter label="Annual maximum" text="$1,050 of $1,500 left" value={450} max={1500} />
          <div className={styles.row}>
            <Face letters="AS" size="large" />
            <Face letters="AS" />
            <Mark>Plain</Mark>
            <Mark kind="accent">Preauthorized</Mark>
            <Mark kind="good">Signed</Mark>
            <Mark kind="attention">Premedicate</Mark>
            <Mark kind="danger" icon="warning">
              Allergy
            </Mark>
            <Status kind="good">Seated</Status>
            <Status kind="attention">Arrived</Status>
            <Status kind="accent">Confirmed</Status>
            <Status kind="danger">Unconfirmed</Status>
            <Status>Dismissed</Status>
            <Status color="#c8e6c0">The practice's own</Status>
            <Tile icon="chat" isRound />
          </div>
          <div className={styles.row}>
            {(Object.keys(icons) as IconName[]).map((name) => (
              <span key={name} title={name}>
                <Icon name={name} />
              </span>
            ))}
          </div>
        </Card>
      </div>
    </Group>
  );
}

function Plan() {
  return (
    <Group title="A list with subtotals">
      <div className={styles.short}>
        <Grid
          label="Plan"
          rows={lines}
          columns={lineColumns}
          rowKey={lineKey}
          isSum={isSum}
          selection="many"
          menu={() => [{ text: "Schedule", onSelect: () => {} }]}
          actions={() => <Button kind="primary">Schedule</Button>}
        />
      </div>
    </Group>
  );
}

const providers = [
  { value: 1, short: "EXAM", text: "Dr. Example", about: "Dentist", color: "#2f74e0" },
  { value: 2, short: "SAMP", text: "Dr. Sample", about: "Dentist", color: "#d9822b" },
  { value: 3, short: "MUST", text: "R. Muster", about: "Hygienist", color: "#2a9d67" },
  { value: 4, short: "OLD", text: "Dr. Trial", about: "Dentist", color: "#8492aa", isHidden: true },
];
const carriers = ["Example", "Sample", "Model", "Pattern", "Test", "Trial", "Draft", "Specimen", "Dummy", "Muster"].map(
  (name, value) => ({ value, text: `${name} Dental Plan` }),
);

function Payment() {
  const [amount, setAmount] = useState<number | null>(8600);
  const [day, setDay] = useState<string | null>("2027-01-12");
  const [type, setType] = useState<number | null>(1);
  const [note, setNote] = useState("");
  const [time, setTime] = useState<number | null>(570);
  const [provider, setProvider] = useState<number | null>(1);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set([1, 3]));
  const [color, setColor] = useState("#d9822b");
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
          <TimeField label="Time" value={time} now={552} onChange={setTime} />
          <PickField
            label="Provider"
            value={provider}
            onChange={setProvider}
            choices={providers}
            canBeNone
            showHidden="Show all"
          />
          <PickManyField
            label="Carriers"
            values={chosen}
            onChange={setChosen}
            choices={carriers}
            things="carriers"
            none="All carriers"
          />
          <ColorField label="Color" value={color} onChange={setColor} />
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
