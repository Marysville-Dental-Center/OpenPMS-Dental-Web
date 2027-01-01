// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another module opens it: for an address that is there, and for a new one of somebody.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { expect, test, vi } from "vitest";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults } from "../../../ui/testing";
import { openAt } from "../testing";

let inputs: PanelInputs["email-address"];
// Another page that opens the panel.
vi.mock("../pages/this-computer", () => ({
  default: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("email-address", inputs);
      isOpened.current = true;
    });
    return <h1>Another page</h1>;
  },
}));
const start = (next: typeof inputs, has: readonly string[]) => {
  inputs = next;
  return openAt("/setup/this-computer", { has });
};
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));

test("a new one belongs to the person for whom it was opened, and nobody else can be chosen", async () => {
  const { last } = start({ UserNum: 7 }, ["Setup"]);
  const add = await panel("Add Email Address");
  expect(add.queryByLabelText("User")).toBeNull();
  fireEvent.change(add.getByLabelText(/^Username or email address/), { target: { value: "walk@example.com" } });
  fireEvent.change(add.getByLabelText(/^Outgoing SMTP Server/), { target: { value: "smtp.example.com" } });
  fireEvent.change(add.getByLabelText(/^New password/), { target: { value: "made-up" } });
  await expectNoAxeFaults();
  fireEvent.click(add.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("POST /api/v1/emailaddresses/{}/Password")?.body).toEqual({ Password: "made-up" }));
  expect(last("POST /api/v1/emailaddresses")?.body).toMatchObject({ EmailUsername: "walk@example.com", UserNum: 7 });
});

test("one that is there has its sign-in; without the permission it is only shown", async () => {
  start({ EmailAddressNum: 9003 }, ["Setup"]);
  const edit = await panel("Edit Email Address");
  expect(edit.getByRole("button", { name: "Sign in..." })).toBeTruthy();
  start({ EmailAddressNum: 9003 }, []);
  const look = await panel("Edit Email Address");
  expect(look.queryByRole("button", { name: "Save" })).toBeNull();
  expect(look.queryByRole("button", { name: "Sign in..." })).toBeNull();
});

test("a new one without the permission, and one that is gone, say so", async () => {
  start({ UserNum: 7 }, []);
  expect(await screen.findByText(/You need the permission "Setup"/)).toBeTruthy();
  start({ EmailAddressNum: 1 }, ["Setup"]);
  expect(await screen.findByText("This address isn't there any more.")).toBeTruthy();
});
