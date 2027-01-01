// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt } from "../testing";

giveSizes();
const has = ["Advertising"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
/** All three who have an address. */
const choose = async () => {
  await screen.findByText(/Return address/);
  press("Select Patients");
  await screen.findByText("Model, Carla");
  press("Select All");
  press("OK");
  await waitFor(() => expect(screen.getByText("Recipients").nextSibling?.textContent).toBe("3"));
};

test("who is chosen has a whole address, and the server counts the cards", async () => {
  const { of } = openAt("/postcards", { has });
  await screen.findByText(/Return address/);
  await expectNoAxeFaults(document.body);
  press("Select Patients");
  await screen.findByText("Model, Carla");
  expect(screen.queryByText("Muster, Paul")).toBeNull();
  await expectNoAxeFaults(document.body);
  press("Select All");
  press("OK");
  fireEvent.click(await screen.findByRole("checkbox", { name: /One card per household/ }));
  await screen.findByText("1 share a household card");
  expect(screen.getByText("Recipients").nextSibling?.textContent).toBe("2");
  expect(of("GET /patients/ForMailing")[0]?.query).toMatchObject({ PatStatuses: "Patient", SeenSince: "2024-01-12" });
});

test("an order: first its price, then a question, and it is bought once", async () => {
  const { of } = openAt("/postcards", { has });
  await choose();
  press("Place order...");
  const question = within(await screen.findByRole("dialog"));
  question.getByText("Estimated total: $2.40");
  question.getByText(/Sandbox \(nothing is printed or mailed\)/);
  expect(of("POST /postcards/Orders")).toHaveLength(0);
  fireEvent.click(question.getByRole("button", { name: "Place the order" }));
  await screen.findByText(/Placed: order 70500/);
  expect(of("POST /postcards/Orders").map(({ body }) => body)).toEqual([{ EstimateID: "e3-4021-Standard" }]);
});

test("the answer to an order is lost: the same order goes out again, with no question and no other price", async () => {
  const { of, office } = openAt("/postcards", { has });
  await choose();
  press("Estimate");
  await screen.findByText("$2.40");
  office.instead = ({ name }) => {
    if (name === "POST /postcards/Orders") throw new Lost(false);
  };
  press("Place order...");
  await answer("Place the order");
  await screen.findByText(/It is not known whether the order reached the vendor/);
  office.instead = () => undefined;
  press("Place order again");
  await screen.findByText(/Placed: order 70500/);
  const sent = of("POST /postcards/Orders");
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toEqual(sent[0]?.body);
  expect(sent[1]?.headers.get("Idempotency-Key")).toBe(sent[0]?.headers.get("Idempotency-Key"));
  expect(of("POST /postcards/Estimate")).toHaveLength(1);
});

test("an order in doubt is settled by a person, and another one is asked about", async () => {
  const { of, postcards } = openAt("/postcards", { has });
  postcards.state.next = "InDoubt";
  await choose();
  press("Place order...");
  await answer("Place the order");
  await screen.findByText(/gave no clear answer: the order may have been placed/);
  postcards.state.next = "Placed";
  press("Place order...");
  await answer("Place the order");
  await screen.findByText(/This may be the same mailing/);
  await answer("Don't order");
  expect(postcards.made).toHaveLength(1);
  press("Settle...");
  const question = within(await screen.findByRole("dialog"));
  const buttons = question.getAllByRole("button");
  expect(buttons.map((one) => one.textContent)).toEqual(["It isn't there", "Send it again", "Cancel"]);
  expect(document.activeElement).toBe(buttons[2]);
  expect(new Set(buttons.map((one) => one.className)).size).toBe(1);
  await expectNoAxeFaults(document.body);
  question.getByText(/did not find it/);
  fireEvent.click(question.getByRole("button", { name: "It isn't there" }));
  await screen.findByText(/Nothing was bought/);
  expect(of("POST /postcards/OrderResolve").map(({ body }) => body.Outcome)).toEqual(["Look", "NotPlaced"]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Settle..." })).toBeNull());
});

test("addresses that the vendor can't deliver to are taken out after a question", async () => {
  openAt("/postcards", { has });
  await choose();
  press("Check addresses");
  within(await screen.findByRole("dialog")).getByText(/Invalid addresses: 1. Model, Carla/);
  await answer("Remove them");
  await waitFor(() => expect(screen.getByText("Recipients").nextSibling?.textContent).toBe("2"));
});

test("a pending order is canceled after a question", async () => {
  const { of } = openAt("/postcards", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  await answer("Cancel the order");
  await screen.findByText("The order is canceled.");
  expect(of("POST /postcards/OrderCancel")[0]?.body).toEqual({ ClinicNum: 0, OrderID: 70461 });
});

test("a new design opens the vendor's editor in a window of its own", async () => {
  const { of } = openAt("/postcards", { has });
  await screen.findByText(/Return address/);
  const tab = { opener: window, location: { href: "" }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  press("New design");
  const made = within(await screen.findByRole("complementary", { name: "New Design" }));
  await expectNoAxeFaults(document.body);
  fireEvent.click(made.getByRole("button", { name: "Open the editor" }));
  made.getByText("Enter a name for the design.");
  fireEvent.change(made.getByRole("textbox", { name: /Design name/ }), { target: { value: "Spring" } });
  fireEvent.click(made.getByRole("button", { name: "Open the editor" }));
  await waitFor(() => expect(tab.location.href).toBe("https://www.example.com/editor"));
  expect(tab.opener).toBeNull();
  expect(of("POST /postcards/DesignEditor")[0]?.body).toEqual({ ClinicNum: 0, Name: "Spring", Size: "46" });
});

test("patients aren't searched, or taken, by another day than the one that stands there", async () => {
  const { of } = openAt("/postcards", { has: ["Advertising"] });
  fireEvent.click(await screen.findByRole("button", { name: "Select Patients" }));
  const day = await screen.findByLabelText("Exclude patients not seen since: day");
  await waitFor(() => expect(of("GET /patients/ForMailing")).toHaveLength(1));
  fireEvent.change(day, { target: { value: "13/45/2026" } });
  for (const name of ["Refresh", "OK"]) {
    fireEvent.click(screen.getByRole("button", { name }));
    await screen.findByText(/^Please fix data entry errors first\. Exclude patients not seen since: day: /);
  }
  expect(of("GET /patients/ForMailing")).toHaveLength(1);
});
