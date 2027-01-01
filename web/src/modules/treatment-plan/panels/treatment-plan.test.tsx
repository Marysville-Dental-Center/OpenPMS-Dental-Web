// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another module opens it: it knows the plan's number and nothing else.
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { AskProvider } from "../../../ui/Dialog";
import { giveSizes } from "../../../ui/testing";
import { listsAnswer } from "../invented";
import TreatmentPlanPanel from "./treatment-plan";

giveSizes();
// Without the page around it there is nothing that it could leave.
vi.mock("../../../app/panel", () => ({ useUnsaved: () => {}, useSidePanel: () => ({ open: async () => true }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const plan = (TreatPlanNum: number, TPStatus: string) => ({ TreatPlanNum, TPStatus, PatNum: 912, Heading: TPStatus });
const answers: Record<string, unknown> = {
  "/api/v1/referencedata": listsAnswer(),
  "/api/v1/treatplans/40": plan(40, "Saved"),
  "/api/v1/treatplans/50": plan(50, "Active"),
  "/api/v1/patients/912/TreatPlanEdit": {
    PatNum: 912,
    TreatPlan: plan(50, "Active"),
    TreatPlanETag: "1",
    TreatPlanNumUnassigned: null,
    HasDiscountPlan: false,
    Procedures: [],
    Covers: { PatNums: [912] },
  },
};

const show = (inputs: { TreatPlanNum: number }) => {
  vi.stubGlobal("fetch", async (address: string) => {
    const answer = answers[address.split("?")[0] ?? ""];
    const body = answer ?? { type: "about:blank", title: "", status: 404, code: "not_found" };
    return new Response(JSON.stringify(body), {
      status: answer ? 200 : 404,
      headers: { "Content-Type": "application/json" },
    });
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <NoticeProvider>
        <AskProvider>
          <TreatmentPlanPanel inputs={inputs} onClose={() => {}} />
        </AskProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
};

test("it finds out which kind of plan it is", async () => {
  show({ TreatPlanNum: 40 });
  await screen.findByLabelText("Presenter");
  expect(screen.getByRole("heading", { level: 2, name: "Edit Treatment Plan" })).toBeTruthy();
  cleanup();
  show({ TreatPlanNum: 50 });
  await screen.findByRole("grid", { name: "Available Procedures" });
  expect(screen.getByRole("heading", { level: 2, name: "Current Treatment Plan" })).toBeTruthy();
});

test("a plan that is gone", async () => {
  show({ TreatPlanNum: 99 });
  await screen.findByText("This treatment plan was deleted by someone else.");
});
