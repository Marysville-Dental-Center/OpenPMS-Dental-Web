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
const start = (next: typeof inputs, has: readonly string[], lists = {}) => {
  inputs = next;
  return openAt("/setup/this-computer", { has, lists });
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

const sendsFrom = (usual: string) => ({
  Prefs: [
    { PrefName: "EmailDefaultAddressNum", ValueString: usual },
    { PrefName: "EmailNotifyAddressNum", ValueString: "0" },
  ],
});
test("one's own needs no permission, unless the practice sends from it too; the certificates stay with Setup", async () => {
  const { last } = start({ EmailAddressNum: 9003 }, [], sendsFrom("9001"));
  const edit = await panel("Edit Email Address");
  await edit.findByRole("button", { name: "Sign in..." });
  expect(edit.queryByText(/certificate/i)).toBeNull();
  fireEvent.change(edit.getByLabelText(/^Email address of sender/), { target: { value: "Fran <fran@example.com>" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("PUT /api/v1/emailaddresses/{}")).toBeTruthy());
  start({ EmailAddressNum: 9003 }, [], sendsFrom("9003"));
  const look = await panel("Edit Email Address");
  await new Promise((done) => setTimeout(done, 50));
  expect(look.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a new one without the permission, and one that is gone, say so", async () => {
  start({ UserNum: 7 }, []);
  expect(await screen.findByText(/You need the permission "Setup"/)).toBeTruthy();
  start({ EmailAddressNum: 1 }, ["Setup"]);
  expect(await screen.findByText("This address isn't there any more.")).toBeTruthy();
});

test("with something else of the address a new password goes in the same save, as the server wants it for another mail server", async () => {
  const { last, asked } = start({ EmailAddressNum: 9001 }, ["Setup"]);
  const edit = await panel("Edit Email Address");
  fireEvent.change(edit.getByLabelText(/^Outgoing Port/), { target: { value: "465" } });
  fireEvent.change(edit.getByLabelText(/^New password/), { target: { value: "made-up" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/emailaddresses/{}")?.body).toEqual({ ServerPort: 465, Password: "made-up" }),
  );
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Email Address" })).toBeNull());
  expect(asked.some(({ name }) => name.endsWith("/Password"))).toBe(false);
});

test("a new password alone goes alone", async () => {
  const { last, asked } = start({ EmailAddressNum: 9001 }, ["Setup"]);
  const edit = await panel("Edit Email Address");
  fireEvent.change(edit.getByLabelText(/^New password/), { target: { value: "made-up" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("POST /api/v1/emailaddresses/{}/Password")?.body).toEqual({ Password: "made-up" }));
  expect(asked.some(({ name }) => name.startsWith("PUT"))).toBe(false);
});
