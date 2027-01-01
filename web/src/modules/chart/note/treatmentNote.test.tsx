// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note beside the teeth: typed in a panel, saved by its version, and never over a colleague's words unseen.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults } from "../../../ui/testing";
import { makeChart } from "../testing";
import { closeChart, openChart, PatNum, TestServer } from "../testServer";

const saveIt = `PUT /patientnotes/${PatNum}`;
const readIt = `GET /patientnotes/${PatNum}`;
const chartWith = (Treatment: string, ETag: string) =>
  makeChart({ PatientNote: { Treatment }, ETags: [{ Resource: "patientnotes", Key: PatNum, ETag }] } as never);

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.chart = chartWith("Crown first", '"n1"');
});
afterEach(closeChart);

const panel = () => screen.getByRole("complementary", { name: "Treatment Note" });
const field = () => within(panel()).getByRole("textbox", { name: "Treatment Note" }) as HTMLTextAreaElement;
const press = (name: string) => fireEvent.click(within(panel()).getByRole("button", { name }));
const open = async () => {
  await openChart(server);
  fireEvent.click(screen.getAllByRole("button", { name: "Edit the treatment note" })[0] as HTMLElement);
  await waitFor(() => expect(field()).toBeTruthy());
};
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const saves = () => server.saves.filter(({ method }) => method === "PUT");

test("it is saved by the version that was read, and that field alone", async () => {
  server.answer(saveIt, { body: { PatNum, Treatment: "Crown first, then fillings" }, etag: '"n2"' });
  await open();
  expect(field().value).toBe("Crown first");
  await expectNoAxeFaults(panel());
  type("Crown first, then fillings");
  press("Save");
  await screen.findByText("Treatment note: saved.");
  expect(saves()).toHaveLength(1);
  expect(saves()[0]?.body).toEqual({ Treatment: "Crown first, then fillings" });
  expect(saves()[0]?.headers.get("If-Match")).toBe('"n1"');
  expect(screen.queryByRole("complementary", { name: "Treatment Note" })).toBeNull();
});

test("nothing typed, nothing sent", async () => {
  await open();
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Treatment Note" })).toBeNull());
  expect(saves()).toEqual([]);
});

test("a colleague was faster: both texts stand there, and can be joined", async () => {
  server.answer(saveIt, server.refuse("changed", {}, 412), { body: { PatNum, Treatment: "" }, etag: '"n3"' });
  server.answer(readIt, { body: { PatNum, Treatment: "Crown first\r\nAllergic to made-up pills" }, etag: '"n2"' });
  await open();
  type("Crown first\nNight guard");
  press("Save");
  await within(panel()).findByText(/Allergic to made-up pills/);
  expect(field().value).toBe("Crown first\nNight guard");
  press("Join Both");
  expect(field().value).toMatch(/^Crown first\nAllergic to made-up pills\n-+\nNight guard$/);
  press("Save");
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]?.headers.get("If-Match")).toBe('"n2"');
});

test("the page reads a colleague's note while one types: the save still goes by the version one began with", async () => {
  server.answer(saveIt, server.refuse("changed", {}, 412));
  server.answer(readIt, { body: { PatNum, Treatment: "Theirs" }, etag: '"n2"' });
  await open();
  type("Mine");
  server.chart = chartWith("Theirs", '"n2"');
  server.tells("patientnote.updated");
  // It shows beside the teeth already.
  await waitFor(() => expect(screen.getAllByText("Theirs").length).toBeGreaterThan(0));
  expect(field().value).toBe("Mine");
  press("Save");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.headers.get("If-Match")).toBe('"n1"');
  await within(panel()).findByRole("button", { name: "Join Both" });
});

test("theirs stays, when one wants that", async () => {
  server.answer(saveIt, server.refuse("changed", {}, 412));
  server.answer(readIt, { body: { PatNum, Treatment: "Theirs" }, etag: '"n2"' });
  await open();
  type("Mine");
  press("Save");
  await within(panel()).findByText("Theirs");
  press("Keep Theirs");
  expect(field().value).toBe("Theirs");
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Treatment Note" })).toBeNull());
  expect(saves()).toHaveLength(1);
});

test("an answer that was lost: the same again is the same save", async () => {
  server.answer(saveIt, "lost", { body: { PatNum, Treatment: "More" }, etag: '"n2"' });
  await open();
  type("More");
  press("Save");
  await within(panel()).findByText(/may have been saved/);
  // It was done, and the page has read that meanwhile.
  server.chart = chartWith("More", '"n2"');
  press("Save");
  await screen.findByText("Treatment note: saved.");
  const [first, second] = saves();
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  expect(second?.headers.get("If-Match")).toBe('"n1"');
});
