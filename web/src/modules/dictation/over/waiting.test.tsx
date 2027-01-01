// SPDX-License-Identifier: AGPL-3.0-or-later
// "Dictations (3)" in the header: whom it is for, what it counts, and where it stands on a phone.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults } from "../../../ui/testing";

const session = {
  ...{ SessionId: "s1", CsrfToken: "c", User: { UserNum: 1, UserName: "Fran Dummy" }, EndsAt: "", IdleMinutes: 20 },
  ...{ Workstation: { Name: "", IsShared: false, HasHelper: false }, Version: "0" },
};
const job = (JobNum: number, more: object = {}) => ({
  ...{ JobNum, Kind: "Note", State: "Ready", PatNum: 912, AuthorUserNum: 1, ProvNum: null },
  Place: { Window: "FormProcGroup", Field: "Note" },
  ...{ DateTimeCreated: "2026-12-31T18:00:00Z", DateTimeExpires: "2099-01-01T00:00:00Z" },
  ...more,
});
let jobs: object[];
let paths: string[];
let permissions: string[];
let isOn: boolean;
let asked: string[];
let stream: EventTarget;

beforeEach(() => {
  jobs = [
    job(1),
    // Of the provider who one is oneself, spoken by an assistant.
    job(2, { AuthorUserNum: 9, ProvNum: 4 }),
    job(3, { State: "Failed", Failure: { Reason: "silent" } }),
    // On its way; somebody else's; and a text that is written from the chart.
    job(4, { State: "Waiting" }),
    job(5, { AuthorUserNum: 9, ProvNum: 5 }),
    job(6, { Kind: "Document" }),
  ];
  paths = ["/speech/jobs"];
  permissions = ["SpeechDictate"];
  isOn = true;
  asked = [];
  vi.stubGlobal("fetch", async (address: string) => {
    const url = new URL(address, "http://x");
    const path = url.pathname.replace("/api/v1", "");
    asked.push(path);
    const say = (body: object, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/app/session") return say(session);
    if (path === "/auth/me") return say({ Permissions: permissions.map((PermType) => ({ PermType })) });
    if (path === "/capabilities") {
      const Resources = paths.map((Path) => ({ Path, Since: "1.0", Features: [] }));
      return say({ TimeZone: "America/Los_Angeles", Parts: [{ Name: "speech", Resources }] });
    }
    if (path === "/settings/values") return say({ Part: "Speech", Values: { "Speech.Enabled": isOn } });
    if (path === "/speech/jobs") return say({ Items: jobs, Next: null });
    if (path === "/referencedata") {
      const rows: Record<string, object[]> = { Userods: [{ UserNum: 1, UserName: "Fran Dummy", ProvNum: 4 }] };
      const Items = (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] }));
      return say({ Items, ServerDateTime: new Date().toISOString() });
    }
    return say({ type: "about:blank", title: "", status: 404, code: "not_found" }, 404);
  });
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream = this;
      }
      close() {}
    },
  );
  history.replaceState(null, "", "/about");
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});
const button = () => screen.queryByRole("button", { name: /^Dictations/ });

test("it says how many of one's own can be reviewed, hears when one is done, and opens the list", async () => {
  render(<Frame />);
  const shown = await screen.findByRole("button", { name: "Dictations (3)" });
  await expectNoAxeFaults();
  jobs = jobs.slice(1);
  const data = { EventNum: 7, Type: "speech.job.changed", PatNum: 912, ServerDateTime: "2027-01-01T09:00:00" };
  act(() => void stream.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(data) })));
  await screen.findByRole("button", { name: "Dictations (2)" }, { timeout: 4000 });
  // In a window of this width the words are left to the name, and the number shows.
  expect(shown.textContent).toBe("2");
  fireEvent.click(shown);
  await screen.findByRole("complementary", { name: "Dictations" });
});

test("with none it is there without a number", async () => {
  jobs = [];
  render(<Frame />);
  await screen.findByRole("button", { name: "Dictations" });
});

test.each([
  ["the server has no dictations", { paths: [] }],
  ["the practice has turned it off", { isOn: false }],
  ["one may not dictate", { permissions: [] }],
])(
  "nothing shows and nothing is counted when %s",
  async (_, now: { paths?: string[]; isOn?: boolean; permissions?: string[] }) => {
    paths = now.paths ?? paths;
    isOn = now.isOn ?? isOn;
    permissions = now.permissions ?? permissions;
    render(<Frame />);
    await screen.findByRole("button", { name: /^Fran Dummy/ });
    await waitFor(() => expect(asked).toContain("/auth/me"));
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(button()).toBeNull();
    expect(asked).not.toContain("/speech/jobs");
  },
);

test("on a phone it is in the person's menu, as the header has no room for it", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: /^Fran Dummy/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Dictations (3)" }));
  await screen.findByRole("complementary", { name: "Dictations" });
  expect(button()).toBeNull();
});
