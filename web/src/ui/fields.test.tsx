// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields whose lists open below them.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ColorField } from "./ColorField";
import { DateField } from "./DateField";
import { DateTimeField } from "./DateTimeField";
import { PickField, PickManyField } from "./PickField";
import { TimeField } from "./TimeField";
import { expectNoAxeFaults } from "./testing";
import { readTime, timeFrom, timeTo } from "./times";

beforeEach(cleanup);

const providers = [
  { value: 1, short: "EXAM", text: "Dr. Example", about: "Dentist", color: "#2f74e0" },
  { value: 2, short: "MUST", text: "R. Muster", about: "Hygienist" },
  { value: 3, short: "OLD", text: "Dr. Trial", isHidden: true },
];
const change = vi.fn();
beforeEach(() => void change.mockClear());

function One(props: Partial<ComponentProps<typeof PickField<number>>>) {
  const [value, setValue] = useState<number | null>(1);
  return (
    <PickField
      label="Provider"
      choices={providers}
      value={value}
      onChange={(next) => {
        change(next);
        setValue(next);
      }}
      {...props}
    />
  );
}
const field = () => screen.getByRole("combobox", { name: "Provider" });
const names = () => screen.getAllByRole("option").map((one) => one.textContent);
const key = (name: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name });

test("one of a list: by mouse, by arrow and by letter; the hidden ones on demand", async () => {
  render(<One canBeNone showHidden="Show all" me={2} />);
  expect(field().textContent).toBe("Dr. Example");
  fireEvent.click(field());
  expect(names()).toEqual(["EXAMDr. ExampleDentist", "MUSTR. MusterHygienist"]);
  await expectNoAxeFaults();
  key("ArrowDown");
  key("Enter");
  expect(field().textContent).toBe("R. Muster");
  expect(document.activeElement).toBe(field());
  expect(screen.queryByRole("listbox")).toBeNull();

  key("e");
  key("Enter");
  expect(change).toHaveBeenLastCalledWith(1);
  key("ArrowDown");
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  fireEvent.click(screen.getByRole("option", { name: /Trial/ }));
  expect(change).toHaveBeenLastCalledWith(3);
  key("ArrowDown");
  fireEvent.click(screen.getByRole("button", { name: "Select me" }));
  expect(change).toHaveBeenLastCalledWith(2);
  key("ArrowDown");
  fireEvent.click(screen.getByRole("button", { name: "None" }));
  expect(change).toHaveBeenLastCalledWith(null);
  key("ArrowDown");
  key("Escape");
  expect(screen.queryByRole("listbox")).toBeNull();
});

// No letter chooses a name that doesn't have what was typed: that name, or nothing. In a short list and in a long one.
describe.each([0, 12])("a name that is typed, in a list with %i more", (more) => {
  const list = (...texts: string[]) =>
    [...texts, ...Array.from({ length: more }, (_, at) => `Sample ${at}`)].map((text, at) => ({
      value: at + 10,
      text,
    }));
  const some = list("Anesthetic", "Codeine", "Latex", "Lanolin", "Old rows, latex", "Penicillin");
  const show = (choices = some) => {
    render(<One choices={choices} value={null} />);
    act(() => field().focus());
  };
  const search = () => screen.getByRole("combobox", { name: "Search Provider" }) as HTMLInputElement;
  /** As it comes from the keys: the first letter opens the list, and the others go to the search. */
  const type = (letters: string) => {
    key(letters[0] as string);
    for (let length = 2; length <= letters.length; length++)
      fireEvent.change(search(), { target: { value: letters.slice(0, length) } });
  };
  /** The one that a screen reader is told of. */
  const marked = () => {
    const id = document.activeElement?.getAttribute("aria-activedescendant");
    return id ? document.getElementById(id)?.textContent : undefined;
  };

  test("is that name: its later letters don't lead to another one", async () => {
    show();
    type("lat");
    expect(document.activeElement).toBe(search());
    expect(search().value).toBe("lat");
    // Its name begins so. The other has it in a later word.
    expect(marked()).toBe("Latex");
    expect(names()).toEqual(["Latex", "Old rows, latex"]);
    await expectNoAxeFaults();
    key("Enter");
    expect(change.mock.calls).toEqual([[12]]);
    expect(document.activeElement).toBe(field());
  });

  test("two that begin alike are both there, and the arrows go on from the marked one", () => {
    show();
    type("la");
    expect(names()).toEqual(["Latex", "Lanolin", "Old rows, latex"]);
    expect(marked()).toBe("Latex");
    key("ArrowDown");
    expect(marked()).toBe("Lanolin");
    key("Enter");
    expect(change.mock.calls).toEqual([[13]]);
  });

  test("one whose name begins so is marked before one that stands above it", () => {
    show(list("Dust, latex", "Latex"));
    type("l");
    expect(marked()).toBe("Latex");
  });

  test("what isn't there marks nobody, Enter takes nobody, and it is said; with a letter less it is there again", () => {
    show();
    for (const letters of ["lax", "z", "?"]) {
      type(letters);
      expect(marked()).toBeUndefined();
      expect(screen.getByRole("status").textContent).toBe("Nothing found.");
      key("Enter");
      expect(screen.getByRole("listbox")).toBeTruthy();
      key("Escape");
    }
    type("lax");
    fireEvent.change(search(), { target: { value: "la" } });
    expect(marked()).toBe("Latex");
    key("Escape");
    expect(change).not.toHaveBeenCalled();
  });
});

test("a short list that was opened by mouse: no search until somebody types, and then the name that was typed", () => {
  const choices = ["Anesthetic", "Latex"].map((text, value) => ({ value, text }));
  render(<One choices={choices} value={null} />);
  fireEvent.click(field());
  expect(screen.queryByRole("combobox", { name: "Search Provider" })).toBeNull();
  key("l");
  const search = screen.getByRole("combobox", { name: "Search Provider" });
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: "lat" } });
  key("Enter");
  expect(change.mock.calls).toEqual([[1]]);
});

test("who may only read doesn't open it", () => {
  render(<One readOnly />);
  fireEvent.click(field());
  key("ArrowDown");
  expect(screen.queryByRole("listbox")).toBeNull();
});

const carriers = Array.from({ length: 12 }, (_, value) => ({
  value,
  text: value < 3 ? `Sample Dental ${value}` : `Other ${value}`,
}));
function Many() {
  const [values, setValues] = useState<ReadonlySet<number>>(new Set([11]));
  return (
    <PickManyField
      label="Carriers"
      choices={carriers}
      values={values}
      onChange={setValues}
      things="carriers"
      none="All carriers"
    />
  );
}

test("several of a long list: with a search, and all that were found at once", async () => {
  render(<Many />);
  const carriersField = () => screen.getByRole("combobox", { name: "Carriers" });
  expect(carriersField().textContent).toBe("Other 11");
  fireEvent.click(carriersField());
  const search = screen.getByRole("combobox", { name: "Search Carriers" });
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: "den" } });
  expect(names()).toHaveLength(3);
  expect(screen.getByText("3 of 12")).toBeTruthy();
  await expectNoAxeFaults();
  key("Enter");
  expect(carriersField().textContent).toBe("2 carriers");
  fireEvent.click(screen.getByRole("button", { name: "All 3" }));
  expect(carriersField().textContent).toBe("4 carriers");
  fireEvent.change(search, { target: { value: "nobody" } });
  expect(screen.getByText("Nothing found.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "None" }));
  expect(carriersField().textContent).toBe("All carriers");
});

test.each([
  ["930", 570],
  ["9:30", 570],
  ["2p", 840],
  ["2", 840],
  ["12", 720],
  ["12a", 0],
  ["7", 420],
  ["630", 1110],
  ["0630", 390],
  ["14:15", 855],
  ["11:05 PM", 1385],
  ["5:00 p.m.", 1020],
  ["", null],
])("the time %s", (text, minutes) => expect(readTime(text)).toEqual({ value: minutes, fault: null }));
test.each(["25", "9:75", "13p", "0a", "soon"])("%s is no time", (text) =>
  expect(readTime(text).fault).toBe("Invalid time."),
);
test("times as the API writes them", () => {
  expect(timeFrom("2027-01-11T09:30:00")).toBe(570);
  expect(timeFrom("")).toBeNull();
  expect(timeTo(570)).toBe("09:30:00");
});

test("a time is typed, or chosen from the list", async () => {
  render(<TimeField label="Time" value={570} now={552} onChange={change} />);
  const time = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Time" });
  expect(time().value).toBe("9:30 AM");
  time().focus();
  fireEvent.change(time(), { target: { value: "945" } });
  expect(change).toHaveBeenLastCalledWith(585, null);
  fireEvent.keyDown(time(), { key: "ArrowDown", altKey: true });
  const list = screen.getByRole("listbox", { name: "Times for Time" });
  expect(document.activeElement).toBe(list);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("option", { name: /9:12 AM/ }));
  expect(change).toHaveBeenLastCalledWith(552, null);
  expect(document.activeElement).toBe(time());
});

test("the calendar goes to a far month by its name, and a date that may be missing can be cleared", async () => {
  render(<DateField label="Birthdate" value="2027-01-12" onChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Calendar for Birthdate" }));
  fireEvent.click(screen.getByRole("button", { name: "January 2027" }));
  fireEvent.click(screen.getByRole("button", { name: "Earlier years" }));
  fireEvent.click(screen.getByRole("button", { name: "2018" }));
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "May" }));
  fireEvent.click(screen.getByRole("button", { name: "Wednesday, May 9, 2018" }));
  expect(change).toHaveBeenLastCalledWith("2018-05-09", null);
  fireEvent.click(screen.getByRole("button", { name: "Calendar for Birthdate" }));
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(change).toHaveBeenLastCalledWith(null, null);
});

test("a color by its name or its number", async () => {
  render(<ColorField label="Color" value="#d9822b" onChange={change} />);
  fireEvent.click(screen.getByRole("button", { name: "Color" }));
  expect(screen.getByRole("button", { name: "Orange", pressed: true })).toBe(document.activeElement);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "Blue" }));
  expect(change).toHaveBeenLastCalledWith("#2f74e0");
  change.mockClear();
  fireEvent.change(screen.getByRole("textbox", { name: "Hex" }), { target: { value: "#12" } });
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole("textbox", { name: "Hex" }), { target: { value: "1A7A45" } });
  expect(change).toHaveBeenLastCalledWith("#1a7a45");
});

test("a browser that answers scrolling with a promise doesn't break the lists", () => {
  const scroll = vi.fn(() => Promise.resolve());
  const before = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scroll as never;
  try {
    render(<One />);
    fireEvent.click(field());
    key("ArrowDown");
    key("Escape");
    expect(scroll).toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field()).toBeTruthy();
  } finally {
    Element.prototype.scrollIntoView = before;
  }
});

test("a day and a time in one field: a time alone is today's, and both have names for those who hear the page", async () => {
  const change = vi.fn();
  const now = { day: "2027-01-12", minutes: 545 };
  const { rerender } = render(
    <DateTimeField label="Sent" value={{ day: null, minutes: null }} now={now} onChange={change} />,
  );
  await expectNoAxeFaults();
  const time = screen.getByRole("textbox", { name: "Sent: time" });
  fireEvent.change(time, { target: { value: "930" } });
  fireEvent.blur(time);
  expect(change).toHaveBeenLastCalledWith({ day: "2027-01-12", minutes: 570 }, null);
  rerender(<DateTimeField label="Sent" value={{ day: "2027-01-05", minutes: 570 }} now={now} onChange={change} />);
  const day = screen.getByRole("textbox", { name: "Sent: day" });
  fireEvent.change(day, { target: { value: "01/04/2027" } });
  fireEvent.blur(day);
  expect(change).toHaveBeenLastCalledWith({ day: "2027-01-04", minutes: 570 }, null);
});

function Moment({ told }: { told: (fault: string | null) => void }) {
  const [value, setValue] = useState<{ day: string | null; minutes: number | null }>({ day: null, minutes: null });
  return (
    <>
      <DateTimeField
        label="Sent"
        value={value}
        onChange={(next, fault) => {
          setValue(next);
          told(fault);
        }}
      />
      <button type="button" onClick={() => setValue({ day: "2027-02-01", minutes: 600 })}>
        Another one
      </button>
    </>
  );
}

test("a right day takes nothing away from a wrong time, nor the other way round", () => {
  const told = vi.fn();
  render(<Moment told={told} />);
  const type = (name: string, value: string) => {
    const box = screen.getByRole("textbox", { name });
    fireEvent.change(box, { target: { value } });
    fireEvent.blur(box);
  };
  type("Sent: time", "99:99");
  const wrong = told.mock.lastCall?.[0];
  expect(wrong).toBeTruthy();
  type("Sent: day", "1/5/2027");
  expect(told.mock.lastCall?.[0]).toBe(wrong);
  type("Sent: time", "9:30 am");
  expect(told.mock.lastCall?.[0]).toBeNull();

  type("Sent: day", "13/45/2027");
  const day = told.mock.lastCall?.[0];
  expect(day).toBeTruthy();
  type("Sent: time", "10:00 am");
  expect(told.mock.lastCall?.[0]).toBe(day);
  // What the page puts in is right, and nothing of before is left.
  fireEvent.click(screen.getByRole("button", { name: "Another one" }));
  type("Sent: time", "11:00 am");
  expect(told.mock.lastCall?.[0]).toBeNull();
});
