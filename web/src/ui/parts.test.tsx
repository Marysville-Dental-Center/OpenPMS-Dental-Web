// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Bar } from "./Bar";
import { Button } from "./Button";
import { Card, Facts } from "./Card";
import { DateField } from "./DateField";
import { AskProvider, useAsk } from "./Dialog";
import { dayWords, Today, timeText } from "./dates";
import { CheckField, ChoiceField, Fields, NoteField, SwitchField, TextField } from "./Field";
import { useKeys } from "./keys";
import { Meter } from "./Mark";
import { MenuButton, SplitButton } from "./Menu";
import { MoneyField } from "./MoneyField";
import { dollars } from "./money";
import { Panel, Section } from "./Panel";
import { ActivityRow, Rows, TickRow } from "./Rows";
import { Segments } from "./Segments";
import { Empty, Failed, Loading } from "./States";
import { Tabs } from "./Tabs";
import { expectNoAxeFaults } from "./testing";

afterEach(cleanup);

test("a blocked button stays, can be reached, says why, and does nothing", async () => {
  const press = vi.fn();
  render(
    <Button needs="Appointment Move" onPress={press}>
      Move
    </Button>,
  );
  const button = screen.getByRole("button", { name: "Move" });
  fireEvent.click(button);
  expect(press).not.toHaveBeenCalled();
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(button.hasAttribute("disabled")).toBe(false);
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    'You need the permission "Appointment Move".',
  );
  await expectNoAxeFaults();
});

function Dated(props: Partial<ComponentProps<typeof DateField>>) {
  const [day, setDay] = useState<string | null>("2027-01-12");
  return (
    <Today value="2026-12-31">
      <DateField label="Date" value={day} onChange={setDay} {...props} />
      <output>{day}</output>
    </Today>
  );
}

test("a date is typed as in the Windows app, and its fault shows only after one has left the field", async () => {
  render(<Dated />);
  const input = screen.getByLabelText<HTMLInputElement>("Date");
  expect(input.value).toBe("01/12/2027");
  fireEvent.change(input, { target: { value: "0215" } });
  expect(screen.getByRole("status", { hidden: true }).textContent).toBe("2026-02-15");
  fireEvent.blur(input);
  expect(input.value).toBe("02/15/2026");
  fireEvent.change(input, { target: { value: "2/30" } });
  expect(screen.queryByText("Invalid date.")).toBeNull();
  fireEvent.blur(input);
  expect(screen.getByText("Invalid date.")).toBeTruthy();
  expect(input.value).toBe("2/30");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await expectNoAxeFaults();
});

test("arrows, + and - go a day further, but not while a date is half typed", () => {
  render(<Dated />);
  const input = screen.getByLabelText<HTMLInputElement>("Date");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(input.value).toBe("01/11/2027");
  fireEvent.keyDown(input, { key: "+" });
  fireEvent.keyDown(input, { key: "+" });
  expect(input.value).toBe("01/13/2027");
  fireEvent.change(input, { target: { value: "1-12" } });
  expect(fireEvent.keyDown(input, { key: "-" })).toBe(true);
  expect(input.value).toBe("1-12");
});

test("the calendar is worked by keyboard", async () => {
  const done = vi.fn();
  render(<Dated onDone={done} />);
  const input = screen.getByLabelText<HTMLInputElement>("Date");
  fireEvent.keyDown(input, { key: "ArrowDown", altKey: true });
  const calendar = screen.getByRole("dialog", { name: "Calendar for Date" });
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Tuesday, January 12, 2027");
  await expectNoAxeFaults(calendar);
  const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
  press("PageDown");
  press("ArrowDown");
  press("End");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Saturday, February 20, 2027");
  fireEvent.click(document.activeElement ?? document.body);
  expect(input.value).toBe("02/20/2027");
  expect(done).toHaveBeenCalledWith("2027-02-20");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(input);
});

test("an amount is counted in cents and kept within its limits", () => {
  const change = vi.fn();
  render(<MoneyField label="Amount" value={8600} min={0} max={10000} onChange={change} />);
  const input = screen.getByLabelText<HTMLInputElement>("Amount");
  expect(input.value).toBe("86.00");
  fireEvent.change(input, { target: { value: "99.5" } });
  expect(change).toHaveBeenLastCalledWith(9950, null);
  fireEvent.blur(input);
  expect(input.value).toBe("99.50");
  fireEvent.change(input, { target: { value: "101" } });
  fireEvent.blur(input);
  expect(screen.getByText("Number must be less than or equal to 100.00")).toBeTruthy();
});

test("a menu is worked by keyboard and gives the cursor back", async () => {
  const choose = vi.fn();
  render(
    <MenuButton
      entries={[
        { text: "Statement", onSelect: () => choose("Statement") },
        { text: "Walkout", onSelect: () => choose("Walkout"), isChecked: true },
        "line",
        { text: "Refund", onSelect: () => choose("Refund"), needs: "Payment Edit" },
      ]}
    >
      Print
    </MenuButton>,
  );
  const button = screen.getByRole("button", { name: "Print" });
  button.focus();
  fireEvent.click(button);
  expect(document.activeElement?.textContent).toBe("Statement");
  await expectNoAxeFaults();
  const key = (name: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name });
  key("r");
  expect(document.activeElement?.textContent).toContain('You need the permission "Payment Edit".');
  fireEvent.click(document.activeElement ?? document.body);
  expect(choose).not.toHaveBeenCalled();
  key("ArrowDown");
  key("ArrowDown");
  fireEvent.click(document.activeElement ?? document.body);
  expect(choose).toHaveBeenCalledWith("Walkout");
  expect(document.activeElement).toBe(button);
});

function Keys({ hear }: { hear: (key: string) => void }) {
  useKeys([
    { keys: "T", does: "Today", run: () => hear("T") },
    { keys: "F5", does: "Fifth view", run: () => hear("F5") },
    { keys: "Ctrl+S", does: "Save", run: () => hear("save") },
    { keys: "+", does: "Longer", run: () => hear("+") },
  ]);
  return <TextField label="Note" value="" onChange={() => {}} />;
}

test("letters that fit no entry leave every entry, and Enter runs nothing", () => {
  const run = vi.fn();
  const behind = vi.fn();
  render(
    // biome-ignore lint/a11y/noStaticElementInteractions: what lies behind the menu in the page
    <div onKeyDown={behind}>
      <MenuButton
        entries={["Edit", "Set Complete", "Set Aside", "Delete"].map((text) => ({ text, onSelect: () => run(text) }))}
      >
        More
      </MenuButton>
    </div>,
  );
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
  const type = (letters: string) => {
    for (const letter of letters) press(letter);
  };
  type("dex");
  expect(document.activeElement).toBe(screen.getByRole("menu"));
  // Nor does what lies behind it get the key.
  for (const key of ["Enter", " "]) expect(press(key)).toBe(false);
  expect(behind).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  press("ArrowDown");
  expect(document.activeElement?.textContent).toBe("Edit");
  press("x");
  press("ArrowUp");
  expect(document.activeElement?.textContent).toBe("Delete");
  // A space belongs to the name.
  press("ArrowDown");
  type("set a");
  expect(document.activeElement?.textContent).toBe("Set Aside");
});

test("keys without Ctrl don't work while one types, the others do", () => {
  const hear = vi.fn();
  render(<Keys hear={hear} />);
  const input = screen.getByLabelText("Note");
  fireEvent.keyDown(input, { key: "t" });
  expect(hear).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(input, { key: "s", ctrlKey: true })).toBe(false);
  fireEvent.keyDown(input, { key: "F5" });
  fireEvent.keyDown(document.body, { key: "t" });
  fireEvent.keyDown(document.body, { key: "+", shiftKey: true });
  expect(hear.mock.calls.flat()).toEqual(["save", "F5", "T", "+"]);
});

function Edited({
  save,
  close,
  isUnsaved = true,
}: {
  save: () => Promise<boolean | "stays">;
  close: () => void;
  isUnsaved?: boolean;
}) {
  return (
    <AskProvider>
      <Panel title="Payment" about="1/12/2027" onSave={save} onClose={close} isUnsaved={isUnsaved}>
        <Section title="Amounts">
          <Fields>
            <MoneyField label="Amount" value={null} onChange={() => {}} required />
            <NoteField label="Note" value="" onChange={() => {}} hint="Shown on the receipt" />
            <ChoiceField
              label="Type"
              value={null}
              none="Choose one"
              choices={[{ value: 1, text: "Check" }]}
              onChange={() => {}}
            />
            <CheckField label="Print a receipt" checked onChange={() => {}} />
          </Fields>
        </Section>
      </Panel>
    </AskProvider>
  );
}

test("a panel takes the cursor, saves by key, and asks once before it loses something", async () => {
  const save = vi.fn((): Promise<boolean | "stays"> => Promise.resolve(false));
  const close = vi.fn();
  render(<Edited save={save} close={close} />);
  expect(document.activeElement?.textContent).toBe("Payment");
  await expectNoAxeFaults();
  await act(async () => void fireEvent.keyDown(screen.getByLabelText("Note"), { key: "s", ctrlKey: true }));
  expect(save).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  await act(async () => void fireEvent.keyDown(document.body, { key: "Escape" }));
  expect(screen.getByRole("dialog", { name: "Leave without saving?" })).toBeTruthy();
  await expectNoAxeFaults();
  // While the question is open nothing behind it hears a key
  await act(async () => void fireEvent.keyDown(document.body, { key: "s", ctrlKey: true }));
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stay" })));
  expect(close).not.toHaveBeenCalled();
});

const ways: [string, () => void][] = [
  ["the button", () => fireEvent.click(screen.getByRole("button", { name: "Save" }))],
  ["Ctrl+S", () => void fireEvent.keyDown(document.body, { key: "s", ctrlKey: true })],
  ["Ctrl+Enter", () => void fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true })],
];
test.each(ways)(
  "what is saved by %s closes the panel, and a second press while it saves does nothing",
  async (_, go) => {
    let answer: (is: boolean) => void = () => {};
    const save = vi.fn(() => new Promise<boolean>((done) => (answer = done)));
    const close = vi.fn();
    render(<Edited save={save} close={close} />);
    await act(async () => go());
    await act(async () => go());
    expect(save).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    await act(async () => answer(true));
    expect(close).toHaveBeenCalledTimes(1);
  },
);
test.each(ways)("by %s a panel stays when it says so, or when nothing was saved", async (_, go) => {
  const save = vi.fn((): Promise<boolean | "stays"> => Promise.resolve("stays"));
  const close = vi.fn();
  render(<Edited save={save} close={close} />);
  await act(async () => go());
  save.mockResolvedValue(false);
  await act(async () => go());
  expect(save).toHaveBeenCalledTimes(2);
  expect(close).not.toHaveBeenCalled();
});

function Fresh({ takeBack, close }: { takeBack: () => void; close: () => void }) {
  const [isKept, setKept] = useState(false);
  const save = async () => {
    await Promise.resolve();
    setKept(true);
    return true;
  };
  const end = () => {
    if (!isKept) takeBack();
    close();
  };
  return (
    <Panel title="Fresh" onSave={save} onClose={end}>
      Words
    </Panel>
  );
}

test("a panel that takes back what nobody saved doesn't do so after Save", async () => {
  const takeBack = vi.fn();
  const close = vi.fn();
  render(
    <AskProvider>
      <Fresh takeBack={takeBack} close={close} />
    </AskProvider>,
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(takeBack).not.toHaveBeenCalled();
});

test("the keys can scroll a panel in which nothing takes the cursor", () => {
  const size = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
  const words = (
    <Panel title="Words" onClose={() => {}}>
      <p>Long</p>
    </Panel>
  );
  const { rerender } = render(<AskProvider>{words}</AskProvider>);
  const body = () => screen.getByText("Long").parentElement;
  expect(body()?.tabIndex).toBe(0);
  rerender(
    <AskProvider>
      <Panel title="Words" onClose={() => {}}>
        <p>Long</p>
        <input aria-label="Name" />
      </Panel>
    </AskProvider>,
  );
  return waitFor(() => expect(body()?.hasAttribute("tabindex")).toBe(false)).finally(() => size.mockRestore());
});

function Two({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  const ask = useAsk();
  const question = { title: "Delete?", text: "", yes: "Delete" };
  return (
    <Button
      onPress={() => {
        void ask(question).then(onAnswer);
        void ask(question).then(onAnswer);
      }}
    >
      Both
    </Button>
  );
}

test("a second question while one is open is answered with no", async () => {
  const answers: boolean[] = [];
  render(
    <AskProvider>
      <Two onAnswer={(yes) => answers.push(yes)} />
    </AskProvider>,
  );
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Both" })));
  expect(answers).toEqual([false]);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete" })));
  expect(answers).toEqual([false, true]);
});

test("messages and states can be read out", async () => {
  render(
    <>
      <Bar kind="danger" onClose={() => {}}>
        The save was refused.
      </Bar>
      <Bar kind="info">A new version is ready.</Bar>
      <Loading />
      <Empty title="No appointments on this day" />
      <Failed title="Open PMS can't reach its server" request="81f3" onRetry={() => {}} />
    </>,
  );
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  await expectNoAxeFaults();
});

test("segments are one choice, by mouse and by key; more than five are a menu", async () => {
  const onChange = vi.fn();
  const of = (many: number) => Array.from({ length: many }, (_, value) => ({ value, text: `Plan ${value}` }));
  const { rerender } = render(<Segments label="Plan" value={1} segments={of(3)} onChange={onChange} />);
  expect(screen.getByRole("group", { name: "Plan" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Plan 1" })).toHaveProperty("checked", true);
  fireEvent.click(screen.getByRole("radio", { name: "Plan 2" }));
  expect(onChange).toHaveBeenLastCalledWith(2);
  await expectNoAxeFaults();
  rerender(<Segments label="Plan" value={1} segments={of(6)} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Plan 1" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Plan 5" }));
  expect(onChange).toHaveBeenLastCalledWith(5);
});

test("a card has its heading, and names without a value show only when one asks", async () => {
  render(
    <Card title="Contact" actions={<Button>Edit</Button>}>
      <Facts
        facts={[
          { name: "Phone", value: "555-0142" },
          { name: "Email", value: "" },
          { name: "Children", value: 0 },
        ]}
      />
      <Meter label="Annual maximum" text="$50 of $100 left" value={50} max={100} />
    </Card>,
  );
  expect(screen.getByRole("region", { name: "Contact" })).toBeTruthy();
  expect(screen.getAllByRole("term").map((one) => one.textContent)).toEqual(["Phone", "Children"]);
  fireEvent.click(screen.getByRole("button", { name: "Show all (1 more)" }));
  expect(screen.getByText("Nothing entered")).toBeTruthy();
  await expectNoAxeFaults();
});

test("tabs are links: a plain click stays in the app, with Ctrl the browser opens it beside", async () => {
  const go = vi.fn();
  const tabs = [
    { text: "Family", icon: "family", address: "/records/1/family" },
    { text: "Account", icon: "account", address: "/records/1/account" },
  ] as const;
  render(<Tabs label="Record" tabs={tabs} now="/records/1/family" onGo={go} />);
  expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Family");
  const account = screen.getByRole("link", { name: "Account" });
  // There is no second tab in a test.
  account.addEventListener("click", (event) => event.ctrlKey && event.preventDefault());
  fireEvent.click(account, { ctrlKey: true });
  expect(go).not.toHaveBeenCalled();
  fireEvent.click(account);
  expect(go).toHaveBeenCalledWith("/records/1/account");
  await expectNoAxeFaults();
});

test("what is to do has a box, and its words open the thing itself", async () => {
  const tick = vi.fn();
  const open = vi.fn();
  render(
    <Rows label="To do">
      <TickRow title="Sign treatment plan" about="Since June 14" checked={false} onChange={tick} onOpen={open} />
      <TickRow title="Copy the card" checked={false} onChange={tick} why="It belongs to somebody else" />
      <TickRow title="Call the father" checked={false} onChange={tick} />
      <ActivityRow day="Today" icon="chat" title="Text from Anna" about="Confirmed" aside="4:10 PM" onOpen={open} />
    </Rows>,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Sign treatment plan" }));
  expect(tick).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "Copy the card" }));
  expect(tick).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Copy the card"));
  expect(tick).toHaveBeenCalledTimes(1);
  // Where the words open nothing, they belong to the box.
  fireEvent.click(screen.getByText("Call the father"));
  expect(tick).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Text from Anna" }));
  expect(open).toHaveBeenCalledTimes(1);
  await expectNoAxeFaults();
});

test("days and times in words", () => {
  expect(dayWords("2027-01-12", "2027-01-12")).toBe("Today");
  expect(dayWords("2027-01-04", "2027-01-12")).toBe("Jan 4");
  expect(dayWords("2026-12-29", "2027-01-12")).toBe("Dec 29");
  expect(dayWords("2026-05-29", "2027-01-12")).toBe("May 29, 2026");
  expect(dayWords("2027-08-01", "2027-01-12")).toBe("Aug 1, 2027");
  expect(timeText(0)).toBe("12:00 AM");
  expect(timeText(13 * 60 + 5)).toBe("1:05 PM");
  expect(dollars(-86)).toBe("-$86.00");
});

test("a button in two parts: the words do the usual thing, the arrow has the others", async () => {
  const usual = vi.fn();
  const other = vi.fn();
  render(
    <SplitButton onPress={usual} entries={[{ text: "Secondary", onSelect: other }]}>
      New Claim
    </SplitButton>,
  );
  const button = screen.getByRole("button", { name: "New Claim" });
  fireEvent.click(button);
  expect(usual).toHaveBeenCalledTimes(1);
  await expectNoAxeFaults();
  button.focus();
  fireEvent.keyDown(button, { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("menuitem", { name: "Secondary" }));
  expect(other).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(button);
  fireEvent.click(screen.getByRole("button", { name: "More: New Claim" }));
  expect(screen.getByRole("menu", { name: "More: New Claim" })).toBeTruthy();
});

test("a switch counts at once, and says why it can't be changed", async () => {
  const change = vi.fn();
  const { rerender } = render(<SwitchField label="Show hints" hint="Below each title" checked onChange={change} />);
  fireEvent.click(screen.getByRole("switch", { name: /^Show hints/ }));
  expect(change).toHaveBeenCalledWith(false);
  await expectNoAxeFaults();
  rerender(<SwitchField label="Show hints" why="The practice has set it." checked onChange={change} />);
  fireEvent.click(screen.getByRole("switch", { name: /^Show hints/ }));
  expect(change).toHaveBeenCalledTimes(1);
  expect(screen.getByText("The practice has set it.")).toBeTruthy();
});

test("a menu with groups, and entries that one ticks one after the other", async () => {
  const tick = vi.fn();
  render(
    <MenuButton
      entries={[
        { heading: "Columns" },
        { text: "Fee", isChecked: true, staysOpen: true, onSelect: tick },
        { text: "Patient", isChecked: false, staysOpen: true, onSelect: tick },
      ]}
    >
      Show
    </MenuButton>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Fee" }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Patient" }));
  expect(tick).toHaveBeenCalledTimes(2);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});

test("six segments side by side where there is room, each with its hint and a double click", () => {
  const open = vi.fn();
  render(
    <Segments
      label="View"
      value={1}
      most={6}
      segments={[1, 2, 3, 4, 5, 6].map((value) => ({ value, text: `View ${value}`, hint: `F${value}` }))}
      onChange={() => {}}
      onOpen={open}
    />,
  );
  fireEvent.doubleClick(screen.getByTitle("F6"));
  expect(open).toHaveBeenCalledWith(6);
});
