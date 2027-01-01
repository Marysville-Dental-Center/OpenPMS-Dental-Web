// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Manage > E-mail: addresses with their sign-in, templates with their files, and the layout.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import {
  type Address,
  type AddressDraft,
  addressFault,
  draftOf,
  isUnreadOnly,
  putIn,
  returned,
  signInText,
  stateText,
  stored,
  templateFault,
  withUnread,
} from "./manage/emailRules";
import { openAt } from "./testing";

const draft = (more: Partial<AddressDraft>): AddressDraft => ({
  ...draftOf(undefined),
  EmailUsername: "office@example.com",
  SMTPserver: "mail.example.com",
  ...more,
});

test("an address is there once, and a user has one", () => {
  const all = [{ EmailAddressNum: 1, EmailUsername: "Billing@example.com", UserNum: 7 }] as Address[];
  const fault = (more: Partial<AddressDraft>, row?: Address) => addressFault(draft(more), row, all, () => "Fran");
  expect(fault({})).toBeNull();
  expect(fault({ EmailUsername: "" })).toMatch(/valid email/);
  expect(fault({ EmailUsername: "billing@example.com " })).toMatch(/already exists/);
  expect(fault({ EmailUsername: "billing@example.com" }, all[0])).toBeNull();
  expect(fault({ UserNum: 7 })).toBe("User email already exists for Fran.");
  expect(fault({ ServerPort: "x" })).toMatch(/outgoing port/);
  expect(fault({ ServerPort: "x", AuthenticationType: "Google" })).toBeNull();
});

test("an address that signs in has no servers of its own", () => {
  expect(
    stored(draft({ AuthenticationType: "Google", DownloadInbox: true, QueryString: " is:unread " })),
  ).toMatchObject({
    SMTPserver: "smtp.gmail.com",
    ServerPort: 0,
    Pop3ServerIncoming: "pop.gmail.com",
    QueryString: "is:unread",
  });
  expect(stored(draft({ AuthenticationType: "Microsoft", QueryString: "x" }))).toMatchObject({
    SMTPserver: "smtp.outlook.com",
    Pop3ServerIncoming: "",
    QueryString: "",
  });
  expect(stored(draft({ DownloadInbox: true })).DownloadInbox).toBe(false);
  expect(withUnread("in:inbox", true)).toBe("in:inbox is:unread");
  expect(withUnread("in:inbox IS:unread newer_than:3d", false)).toBe("in:inbox newer_than:3d");
  expect(isUnreadOnly("is:unread")).toBe(true);
});

test("what the sign-in came back with is read from the address of the page", () => {
  expect(returned("http://127.0.0.1:53682/?state=abc&code=4%2Fx&scope=y")).toEqual({ State: "abc", Code: "4/x" });
  expect(returned("127.0.0.1:53682/?error=access_denied&state=abc")).toEqual({ State: "abc", Error: "access_denied" });
  expect(returned("https://example.com/")).toBeNull();
  expect(returned("nothing")).toBeNull();
  const answer = { EmailAddressNum: 1, State: "a", ExpiresAt: "", Status: "Failed" as const };
  expect(signInText({ ...answer, Error: "wrong_mailbox" })).toMatch(/Another mailbox/);
  expect(signInText({ ...answer, Error: "access_denied" })).toBe("The sign-in was canceled.");
  expect(stateText({ AuthenticationType: "None", CredentialState: "None" })).toBe("No password is stored.");
});

test("a template has a description, and words", () => {
  const template = { Description: "A", Subject: "", BodyText: "", TemplateType: "Regular" as const, files: [] };
  expect(templateFault(template)).toMatch(/subject and body/);
  expect(templateFault({ ...template, Subject: "B" })).toBeNull();
  expect(templateFault({ ...template, Subject: "B", Description: "" })).toMatch(/description/);
  expect(putIn("Hello ,", "FName", 6)).toBe("Hello [FName],");
});

const panel = (name: RegExp) => screen.findByRole("complementary", { name });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("a new address is saved first, and its password then by itself", async () => {
  const { last } = openAt("/setup/manage/e-mail", { has: ["Setup"] });
  await screen.findByRole("table", { name: "Email addresses" });
  // That of a single user isn't for everybody.
  expect(screen.queryByText("fran@example.com")).toBeNull();
  await expectNoAxeFaults();
  press("Add");
  const open = within(await panel(/Add Email Address/));
  const put = (label: RegExp, value: string) => fireEvent.change(open.getByLabelText(label), { target: { value } });
  put(/Username or email/, "recall@example.com");
  put(/Outgoing SMTP/, "mail.example.com");
  put(/New password/, "made up");
  fireEvent.click(open.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(last("POST /api/v1/emailaddresses/{}/Password")?.body).toEqual({ Password: "made up" }));
  const made = last("POST /api/v1/emailaddresses")?.body;
  expect(made).toMatchObject({ EmailUsername: "recall@example.com", ServerPort: 587, AuthenticationType: "None" });
  expect(JSON.stringify(made)).not.toContain("made up");
});

test("a sign-in goes by way of the address at which the browser ended", async () => {
  const { last } = openAt("/setup/manage/e-mail", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "billing@example.com" }));
  fireEvent.click(await screen.findByRole("button", { name: "Sign in..." }));
  expect((await screen.findByRole("link", { name: "Open the mail service" })).getAttribute("rel")).toBe("noreferrer");
  const paste = (value: string) => {
    fireEvent.change(screen.getByLabelText("Address of that page"), { target: { value } });
    press("Finish the sign-in");
  };
  paste("http://127.0.0.1:53682/?state=other&code=1");
  expect(await screen.findByText(/of another sign-in/)).toBeTruthy();
  paste("http://127.0.0.1:53682/?state=made-up-state&code=abc");
  await waitFor(() =>
    expect(last("POST /api/v1/emailaddresses/{}/CompleteSignIn")?.body).toEqual({
      State: "made-up-state",
      Code: "abc",
    }),
  );
  expect(await screen.findAllByText("Signed in as billing@example.com.")).toBeTruthy();
});

test("the address of a single user isn't that of the practice, and the default one stays", async () => {
  openAt("/setup/manage/e-mail", { has: ["Setup", "SecurityAdmin"], lists: { Prefs: [pref("9001")] } });
  const row = (await screen.findByText("fran@example.com")).closest("tr") as HTMLElement;
  expect(within(row).getByText("Refused")).toBeTruthy();
  const office = screen.getByText("office@example.com").closest("tr") as HTMLElement;
  fireEvent.click(within(office).getByRole("button", { name: /^What can be done/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  expect(await screen.findByText(/It is the default. Choose another one/)).toBeTruthy();
});
const pref = (ValueString: string) => ({ PrefNum: 99001, PrefName: "EmailDefaultAddressNum", ValueString });

test("a field goes into the body where one wrote, and a file with another name is made anew", async () => {
  const { last } = openAt("/setup/manage/e-mail?view=templates", { has: ["Setup", "EmailSend"] });
  fireEvent.click(await screen.findByRole("button", { name: "New patient" }));
  const body = await screen.findByLabelText<HTMLTextAreaElement>("Body");
  await expectNoAxeFaults();
  body.setSelectionRange(5, 5);
  fireEvent.select(body);
  fireEvent.click(screen.getByRole("combobox", { name: "Insert a field" }));
  fireEvent.click(await within(await screen.findByRole("listbox")).findByText(/^\[LName\]/));
  expect(screen.getByLabelText<HTMLTextAreaElement>("Body").value).toBe("Hello[LName] [FName],");
  fireEvent.change(screen.getByLabelText("Name of file 1"), { target: { value: "Map.pdf" } });
  press("Save");
  await waitFor(() => expect(last("DELETE /api/v1/emailattaches/{}")).toBeTruthy());
  expect(last("PUT /api/v1/emailtemplates/{}")?.body).toEqual({ BodyText: "Hello[LName] [FName]," });
  expect(last("POST /api/v1/emailattaches")?.body).toMatchObject({
    EmailTemplateNum: 9101,
    ActualFileName: "Out/example.pdf",
    DisplayedFileName: "Map.pdf",
  });
});

test("the layout needs the place of the email in it", async () => {
  openAt("/setup/manage/e-mail?view=master", { has: ["Setup"] });
  fireEvent.change(await screen.findByRole("textbox", { name: "Master Template" }), { target: { value: "<p>x</p>" } });
  expect(screen.getAllByText(/Without @@@body@@@/).length).toBeGreaterThan(0);
});
