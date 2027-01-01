// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's settings of dictation are in memory on every page, as the header reads them. Who doesn't ask for them gets none all the same.
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { blockedText } from "../../ui/Button";
import { PracticeTime } from "../clock";
import { SessionGate } from "../session";
import { comesLater, useDictationCan, useDictationSettings, useDocuments, useWhyNotRecord } from "./settings";

const session = {
  ...{ SessionId: "s1", CsrfToken: "c", User: { UserNum: 1, UserName: "Fran Dummy" }, EndsAt: "", IdleMinutes: 20 },
  ...{ Workstation: { Name: "", IsShared: false, HasHelper: false }, Version: "0" },
};
let features: string[];
beforeEach(() => {
  features = ["PlaceholderKinds"];
  const say = (body: object, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal("fetch", async (address: string) => {
    const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
    if (path === "/app/session") return say(session);
    if (path === "/auth/me") return say({ Permissions: [{ PermType: "SpeechDictate" }] });
    if (path === "/capabilities") {
      const Resources = [{ Path: "/speech/jobs", Since: "1.0", Features: features }];
      return say({ TimeZone: "America/Los_Angeles", Parts: [{ Name: "speech", Resources }] });
    }
    if (path === "/settings/values")
      return say({ Part: "Speech", Values: { "Speech.Enabled": true, "Speech.DraftsEnabled": true } });
    return say({ type: "about:blank", title: "", status: 404, code: "not_found" }, 404);
  });
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function Header() {
  return <p>{useDictationSettings().settings?.isOn ? "The header has them" : "The header waits"}</p>;
}
function Page() {
  const { aftercare } = useDictationCan();
  const { settings, error } = useDictationSettings({ isOn: aftercare });
  const documents = useDocuments();
  return (
    <p>
      {[
        settings || error ? "settings" : "no settings",
        documents ? "documents" : "no documents",
        blockedText(useWhyNotRecord()),
      ].join(", ")}
    </p>
  );
}
const open = async () => {
  const component = () => (
    <SessionGate>
      <PracticeTime>
        <Header />
        <Page />
      </PracticeTime>
    </SessionGate>
  );
  const router = createRouter({ routeTree: createRootRoute({ component }), history: createMemoryHistory() });
  render(<RouterProvider router={router as never} />);
  await screen.findByText("The header has them");
};

test("the header has read them, and a server without aftercare and recordings has none of what needs these", async () => {
  await open();
  expect(await screen.findByText(`no settings, no documents, ${comesLater}`)).toBeTruthy();
});

test("with aftercare the letter, the narrative and the summary are there", async () => {
  features = ["PlaceholderKinds", "Aftercare"];
  await open();
  expect(await screen.findByText(`settings, documents, ${comesLater}`)).toBeTruthy();
});
