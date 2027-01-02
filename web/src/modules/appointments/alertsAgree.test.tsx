// SPDX-License-Identifier: AGPL-3.0-or-later
// One patient with premedication, an urgent note, an allergy and a problem, as four kinds of users meet them: on the tile of the book, on its card, in
// the panel, in the patient's header, and on the patient's and the appointment's page opened afresh, where nothing has come from the book. What one
// of these says in words no other may call "not shown", and none may be silent where names are kept from somebody: that would be taken for a patient
// without any.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { giveSizes } from "../../ui/testing";
import { Practice, Stream, settle } from "./testing";

giveSizes();
let practice: Practice;
afterEach(() => {
  cleanup();
  practice.end();
  vi.unstubAllGlobals();
});

const day = "2027-05-04";
const facts = {
  premedication: "Premedicate",
  note: "Made-up urgent note",
  allergy: "Made-up latex",
  problem: "Made-up asthma",
};
type Fact = keyof typeof facts;
const urgent: readonly Fact[] = ["premedication", "note"];
const names: readonly Fact[] = ["allergy", "problem"];
/** Which facts a place says in words, and which it calls not shown. */
const reading = (text: string) => ({
  says: (Object.keys(facts) as Fact[]).filter((one) => text.includes(facts[one])),
  denies: text.includes("Other alerts aren't shown to you")
    ? names
    : text.includes("Alerts aren't shown to you")
      ? [...urgent, ...names]
      : [],
});

const frontDesk = [
  "AppointmentsModule",
  "AppointmentEdit",
  "FamilyModule",
  "AccountModule",
  "TPModule",
  "ManageModule",
];
const users = {
  "front desk": { has: frontDesk, maySeeNames: false },
  "front desk of one clinic": { has: frontDesk, maySeeNames: false, isOfOneClinic: true },
  assistant: {
    has: ["AppointmentsModule", "AppointmentEdit", "FamilyModule", "ChartModule", "TPModule", "ImagingModule"],
    maySeeNames: true,
  },
  "medical info viewed, without the Chart": {
    has: ["AppointmentsModule", "AppointmentEdit", "FamilyModule", "MedicalInfoViewed"],
    maySeeNames: true,
  },
  hygienist: {
    has: ["AppointmentsModule", "AppointmentEdit", "ChartModule", "TPModule", "ImagingModule", "ManageModule"],
    maySeeNames: true,
  },
} as const satisfies Record<string, { has: readonly string[]; maySeeNames: boolean; isOfOneClinic?: boolean }>;

/** The made-up practice, with this patient on the first tile of the day. */
async function bookOf({ has, maySeeNames, ...more }: (typeof users)[keyof typeof users]) {
  practice = new Practice([...has]);
  const health = {
    Premed: true,
    MedUrgNote: facts.note,
    Allergies: [{ Allergy: { StatusIsActive: true, Reaction: "Hives" }, AllergyDef: { Description: facts.allergy } }],
    Problems: [{ Disease: {}, DiseaseDef: { DiseaseName: facts.problem } }],
    Medications: [],
  };
  const reads = vi.fn(() => (maySeeNames ? { status: 200, body: health } : { status: 403, body: {} }));
  practice.instead.set("/HealthHistory", reads);
  if ("isOfOneClinic" in more)
    practice.instead.set("/auth/me", () => ({
      status: 200,
      body: {
        User: { UserNum: 1, UserName: "Fran Dummy" },
        Permissions: has.map((PermType) => ({ PermType })),
        Clinics: { Enabled: true, IsRestricted: true, ClinicNums: [1], DefaultClinicNum: 1 },
      },
    }));
  let own: { AptNum: number; PatNum: number } | undefined;
  vi.stubGlobal("fetch", async (address: string, how: never) => {
    const answer = await practice.fetch(address, how);
    if (!address.includes("/appointments/Period")) return answer;
    const body = await answer.json();
    own ??= body.Appointments?.find(
      (one: { PatNum: number; AptStatus: string }) => one.PatNum && one.AptStatus === "Scheduled",
    );
    const Patients = body.Patients?.map((one: { PatNum: number }) =>
      one.PatNum === own?.PatNum ? { ...one, Premed: true, MedUrgNote: facts.note, HasMedicalAlert: true } : one,
    );
    // The names, as the API has them: also for the Family Module alone, when they are asked for.
    const MedicalAlerts = body.Patients?.map(({ PatNum }: { PatNum: number }) => ({
      PatNum,
      AllergiesState: PatNum === own?.PatNum ? "Listed" : "NotEntered",
      Allergies: PatNum === own?.PatNum ? [{ Description: facts.allergy, Reaction: "Hives", IsUnknown: false }] : [],
      ProblemsState: PatNum === own?.PatNum ? "Listed" : "NotEntered",
      Problems: PatNum === own?.PatNum ? [{ DiseaseName: facts.problem, IsUnknown: false }] : [],
    }));
    const isAsked = new URL(address, "http://localhost").searchParams.get("Parts")?.includes("MedicalAlerts");
    return Response.json({
      ...body,
      ...(Patients && { Patients }),
      ...(isAsked && { MedicalAlertsShown: true, MedicalAlerts }),
    });
  });
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const tile = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-appointment="${own?.AptNum}"]`);
    if (!found) throw new Error("The patient isn't in the book");
    return found;
  });
  /** The patient's row, for who may not read the names and comes by the address alone. */
  const row = vi.fn(() => ({ status: 200, body: { PatNum: own?.PatNum, Premed: true, MedUrgNote: facts.note } }));
  practice.instead.set(`/patients/${own?.PatNum}`, row);
  return { tile, reads, row, PatNum: own?.PatNum ?? 0, AptNum: own?.AptNum ?? 0 };
}

test.each(Object.keys(users) as (keyof typeof users)[])(
  "%s: tile, card, panel, header and the pages opened afresh say the same",
  async (who) => {
    const { maySeeNames } = users[who];
    const { tile, reads, row, PatNum, AptNum } = await bookOf(users[who]);
    const said: Record<string, string> = {};
    /** Waits until the place has what belongs there: the rights, and the names where they are read. */
    const look = async (place: string, textOf: () => string | null | undefined, hasNames = false) => {
      await waitFor(() => {
        const text = textOf() ?? "";
        expect(text).toContain(facts.note);
        if (!maySeeNames) expect(text).toContain("aren't shown to you");
        if (maySeeNames && hasNames) expect(text).toContain(facts.allergy);
        said[place] = text;
      });
    };
    await look("tile", () => tile.getAttribute("aria-label"), true);
    await act(async () => void fireEvent.pointerOver(tile, { pointerType: "mouse", buttons: 0 }));
    await look(
      "card",
      () =>
        [...document.querySelectorAll<HTMLElement>("div[aria-hidden=true]")].map((one) => one.textContent).join(" "),
      true,
    );
    fireEvent.click(tile);
    await look("panel", () => document.querySelector("[data-panel]")?.textContent, true);
    // On to the patient's page, as by the link in the panel.
    await act(async () => {
      history.pushState(null, "", `/patients/${PatNum}/appointments`);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    const header = await screen.findByRole("region", { name: "Patient" });
    await look("header", () => within(header).getByText(facts.note).closest("section")?.textContent, true);

    // All that came from the book was enough.
    expect(row).not.toHaveBeenCalled();
    // By the address, a reload, a new tab: nothing is there but what the page itself asks for.
    for (const [place, address] of [
      ["patient's appointments afresh", `/patients/${PatNum}/appointments`],
      ["appointment's page afresh", `/appointments/${AptNum}`],
    ] as const) {
      cleanup();
      history.replaceState(null, "", address);
      render(<Frame />);
      await look(place, () => screen.queryByText(facts.note)?.closest("section, main")?.textContent, true);
    }
    expect(row).toHaveBeenCalledTimes(maySeeNames ? 0 : 2);

    const places = Object.entries(said).map(([place, text]) => ({ place, ...reading(text) }));
    expect(places.map(({ place }) => place)).toEqual([
      ...["tile", "card", "panel", "header"],
      ...["patient's appointments afresh", "appointment's page afresh"],
    ]);
    for (const { place, says, denies } of places) {
      // What is urgent stands in words everywhere, and for everybody.
      expect([place, urgent.filter((one) => !says.includes(one))]).toEqual([place, []]);
      // An allergy by its name for who may read it, in each place, and for nobody else.
      expect([place, says.includes("allergy")]).toEqual([place, maySeeNames]);
      // Nobody is left to take silence for "none": whoever may not read the names is told so in each place, and nobody else is.
      expect([place, denies]).toEqual([place, maySeeNames ? [] : names]);
      for (const other of places)
        expect([place, other.place, says.filter((one) => other.denies.includes(one))]).toEqual([
          place,
          other.place,
          [],
        ]);
    }
    expect(document.body.textContent).not.toContain("couldn't be read: try again");
    if (!maySeeNames) expect(reads).not.toHaveBeenCalled();
    await settle();
  },
);
