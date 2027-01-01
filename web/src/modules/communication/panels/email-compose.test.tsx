// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another module opens it, in its frame: what one sees, what goes to the API, and that a message goes once.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { DoubtProvider } from "../../../app/doubt";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { type PanelInputs, useOpenPanel } from "../../../app/panels";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { chooseText } from "../email/formatted/choice";

giveSizes();

/** The clinic in the header; `undefined` while it isn't known. */
let worksIn: number | undefined;
vi.mock("../../../app/clinicHere", async (original) => ({
  ...(await original<object>()),
  useClinicHere: () => worksIn,
}));

// The panel of an address reads who is signed in.
vi.mock("../../../app/session", async (original) => ({
  ...(await original<object>()),
  useSession: () => ({ session }),
}));

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const ines = { PatNum: 912, FName: "Ines", LName: "Demo", Email: "ines@example.com", ClinicNum: null };
const sent = {
  EmailMessageNum: 801,
  PatNum: 912,
  SentOrReceived: "Sent",
  HtmlType: "Regular",
  Subject: "Statement",
  BodyText: "Attached.",
  FromAddress: "office@example.com",
  ToAddress: "ines@example.com",
  CcAddress: "",
  BccAddress: "",
  RecipientAddress: "",
  MsgDateTime: "2027-01-11T10:05:00-08:00",
  MsgType: "Manual",
  UserNum: 1,
};

let granted: string[];
/** The message as it came is still kept. */
let hasRaw: boolean;
let row: Record<string, unknown>;
let attaches: Record<string, unknown>[];
let lists: Record<string, unknown[]>;
/** What the next sends are answered with; null: no answer comes. */
let sends: ({ status: number; body: Record<string, unknown> } | null)[];
/** Whether the next change of a message is taken. Without one somebody else was first. */
let puts: boolean[];
/** What the next papers are. */
let papers: (string | Promise<string> | { status: number; code: string })[];
let asked: {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  key: string | null;
  match: string | null;
}[];
const sentOnes = () => asked.filter(({ path }) => path === "/emailmessages/Send");
const saves = () =>
  asked.filter(({ method, path }) => method !== "GET" && /^\/email/.test(path) && !/Contacts/.test(path));

async function serve(
  address: string,
  { method = "GET", body, headers }: { method?: string; body?: unknown; headers?: HeadersInit } = {},
) {
  const say = (status: number, answer: unknown) =>
    new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"1"' },
    });
  const path = address.replace("/api/v1", "");
  const given = typeof body === "string" ? JSON.parse(body) : undefined;
  const all = new Headers(headers);
  asked.push({ method, path, body: given, key: all.get("Idempotency-Key"), match: all.get("If-Match") });
  const [plain = ""] = path.split("?");
  if (plain === "/app/session") return say(200, session);
  if (plain === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  if (plain === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (plain === "/referencedata") {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    return say(200, {
      Items: names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (plain === "/patients/912") {
    const facts = {
      NextAppointment: null,
      RecallDateDue: null,
      MonthlyCardsOnFile: "",
      Guarantor: null,
      Family: [],
      ReferredFrom: [],
    };
    return say(200, path.includes("Parts") ? { ...ines, MessageFacts: facts } : ines);
  }
  if (plain === "/patients/912/Family")
    return say(200, {
      Guarantor: 911,
      Members: [{ PatNum: 911, FName: "Jon", LName: "Demo", Email: "jon@example.com" }, ines],
    });
  if (plain === "/patients/912/Referrals") return say(200, { PatNum: 912, RefAttaches: [{ ReferralNum: 8 }] });
  if (plain === "/patients/912/ImagesToChoose")
    return say(200, {
      PatNum: 912,
      Images: [
        {
          DocNum: 31,
          FileName: "card.png",
          ImgType: "Document",
          Description: "Card",
          DateCreated: null,
          DocCategory: null,
        },
        { MountNum: 9, Description: "Series", DateCreated: null, DocCategory: null },
      ],
      Covers: { PatNums: [912] },
    });
  if (plain.startsWith("/app/papers/")) {
    const next = await papers.shift();
    if (next === undefined) throw new TypeError("Failed to fetch");
    return typeof next === "string"
      ? new Response(next, { headers: { "Content-Type": "application/pdf" } })
      : say(next.status, { type: "about:blank", title: "No", ...next });
  }
  if (plain === "/practicefiles")
    return say(200, { Items: ["logo.png", "team.jpg"].map((Name) => ({ Name, Size: 9, ModifiedAt: null })) });
  if (plain === "/practicefiles/File")
    return path.includes("Name=gone.png")
      ? say(404, { type: "about:blank", title: "No", status: 404, code: "file_missing" })
      : new Response(new Blob([Uint8Array.from("\x89PNG\r\n\x1a\n", (one) => one.charCodeAt(0))]), { status: 200 });
  if (plain === "/practicefiles/Files") {
    const about = JSON.parse(await ((body as FormData).get("About") as File).text());
    return about.Name === "logo.png"
      ? say(409, { type: "about:blank", title: "No", status: 409, code: "name_in_use" })
      : say(200, { Name: about.Name, Size: 9, ModifiedAt: null });
  }
  if (plain === "/emailattaches/Files") return say(200, { ActualFileName: "b/77", DisplayedFileName: "" });
  if (plain === "/emailattaches") return say(200, { Items: path.includes("TemplateNum") ? [] : attaches, Next: null });
  if (plain === "/emailattaches/1/File") return new Response(new Blob(["<script>1</script>"]), { status: 200 });
  if (plain === "/emailmessages/Contacts")
    return say(200, { Items: [{ Address: "lab@example.com", NumMessages: 1 }], HasMore: false });
  if (plain === "/emailmessages/Send") {
    const next = sends.shift();
    if (!next) throw new TypeError("Failed to fetch");
    if (next.status === 200) row = { ...sent, ...given, SentOrReceived: "Sent", ...next.body };
    return say(
      next.status,
      next.status === 200 ? row : { type: "about:blank", title: "No", ...next.body, status: next.status },
    );
  }
  if (method === "DELETE") return say(204, null);
  if (method === "PUT" && puts.shift()) {
    row = { ...row, ...given };
    return say(200, row);
  }
  if (method === "PUT")
    return say(412, { type: "about:blank", title: "Changed", status: 412, code: "precondition_failed" });
  if (method === "POST" && plain === "/emailmessages" && drafts > 0) {
    drafts -= 1;
    throw new TypeError("Failed to fetch");
  }
  if (plain === "/emailaddresses/1/Certificates") return say(200, { Items: certificates });
  if (plain === "/emailmessages/801/Decrypt") {
    const next = decrypts.shift();
    if (next?.status !== 200) return say(next?.status ?? 500, { type: "about:blank", title: "No", ...next?.body });
    row = { ...row, SentOrReceived: "ReceivedDirect", BodyText: "Please see this patient." };
    return say(200, row);
  }
  if (plain === "/emailmessages/801/Reprocess") {
    if (!hasRaw) return say(409, { type: "about:blank", title: "No", status: 409, code: "no_raw_message" });
    row = { ...row, BodyText: "As it came" };
    return say(200, row);
  }
  if (method === "POST") return say(201, { ...sent, ...given });
  return plain === `/emailmessages/${row.EmailMessageNum}`
    ? say(200, row)
    : say(404, { type: "about:blank", title: "", status: 404, code: "not_found" });
}

function Page({ inputs }: { inputs: PanelInputs["email-compose"] }) {
  const { panel } = useSidePanel();
  const openPanel = useOpenPanel();
  return (
    <>
      <button type="button" onClick={() => void openPanel("email-compose", inputs)}>
        Open
      </button>
      {panel}
    </>
  );
}

/** So many drafts get no answer. */
let drafts: number;
/** The certificates of the address, and what the next tries to open a message are answered with. */
let certificates: Record<string, unknown>[];
let decrypts: { status: number; body: Record<string, unknown> }[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  granted = ["EmailSend", "EmailMessageDelete", "ChartModule", "FamilyModule"];
  hasRaw = true;
  worksIn = 0;
  row = sent;
  attaches = [];
  asked = [];
  papers = ["%PDF-1.4 made up"];
  sends = [{ status: 200, body: {} }];
  puts = [];
  drafts = 0;
  certificates = [];
  decrypts = [];
  lists = {
    EmailAddresses: [
      {
        EmailAddressNum: 1,
        EmailUsername: "office@example.com",
        SenderAddress: "",
        UserNum: null,
        CredentialState: "Stored",
      },
    ],
    EmailAutographs: [
      {
        EmailAutographNum: 1,
        Description: "Front desk",
        EmailAddress: "office@example.com",
        AutographText: "Example Dental Practice",
      },
    ],
    EmailTemplates: [
      {
        EmailTemplateNum: 1,
        Description: "Hello",
        Subject: "For [NameF]",
        BodyText: "Hello [NameF], [SSN]",
        TemplateType: "Regular",
      },
      { EmailTemplateNum: 2, Description: "News", Subject: "", BodyText: "<b>x</b>", TemplateType: "Html" },
    ],
    Referrals: [{ ReferralNum: 8, FName: "Finn", LName: "Specimen", EMail: "finn@example.com" }],
    Prefs: [{ PrefName: "EmailDefaultAddressNum", ValueString: "1" }],
    Userods: [{ UserNum: 1, UserName: "Fran Dummy" }],
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
  setSession(session);
  chooseText(false);
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(inputs: PanelInputs["email-compose"] = { PatNum: 912 }) {
  const memory = newMemory();
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={memory}>
        <PracticeTime>
          <AskProvider>
            <NoticeProvider>
              <SidePanelProvider>
                <DoubtProvider>
                  <Page inputs={inputs} />
                </DoubtProvider>
              </SidePanelProvider>
            </NoticeProvider>
          </AskProvider>
        </PracticeTime>
      </QueryClientProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  render(<RouterProvider router={router as never} />);
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
}
const textField = async () => (await screen.findByLabelText("Text", { selector: "textarea" })) as HTMLTextAreaElement;
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const isGone = () => waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
const no = (code: string, more = {}) => ({ status: 409, body: { code, ...more } });

test("a new one: to the patient, from the practice, with its autograph; Send sends it once and closes", async () => {
  await open();
  const text = await textField();
  screen.getByRole("heading", { name: "New e-mail to Ines Demo" });
  expect(text.value).toBe("\n\nExample Dental Practice");
  await screen.findByRole("button", { name: "Remove ines@example.com" });
  await expectNoAxeFaults();
  expect(document.activeElement).toBe(field("Subject"));
  change(field("Subject"), "Hello");
  change(text, "One\nTwo");
  press("Send");
  press("Sending");
  await isGone();
  await screen.findByText("E-mail sent");
  expect(sentOnes().map(({ body }) => body)).toEqual([
    {
      EmailAddressNum: 1,
      FromAddress: "office@example.com",
      ToAddress: "ines@example.com",
      CcAddress: "",
      BccAddress: "",
      Subject: "Hello",
      BodyText: "One\r\nTwo",
      HtmlType: "Regular",
      PatNum: 912,
      MsgType: "Manual",
      Attachments: [],
    },
  ]);
  expect(saves()).toHaveLength(1);
  // Nothing of it stays behind, or stands where others see it.
  expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
  expect(`${document.title} ${location.href}`).not.toMatch(/ines|hello|example\.com/i);
  expect(asked.every(({ path }) => !/@|%40|Hello/.test(path))).toBe(true);
});

test("nothing goes before it is known to whom", async () => {
  await open();
  await textField();
  press("Remove ines@example.com");
  press("Send");
  await screen.findByText("At least one recipient is required.");
  const to = screen.getByRole("combobox", { name: /^To/ });
  change(to, "ines");
  fireEvent.keyDown(to, { key: "Enter" });
  await screen.findByText('"ines" is no e-mail address.');
  press("Send");
  expect(sentOnes()).toEqual([]);
});

test("addresses of the family, of a referral, of the mailbox, and typed ones", async () => {
  await open();
  await textField();
  const add = await screen.findByRole("button", { name: "Add from family or referrals" });
  await waitFor(() => expect(add.getAttribute("aria-disabled")).toBeNull());
  await waitFor(() => {
    fireEvent.click(add);
    screen.getByRole("menuitem", { name: /Jon Demo, jon@example.com/ });
  });
  fireEvent.click(screen.getByRole("menuitem", { name: /Jon Demo/ }));
  fireEvent.click(add);
  fireEvent.click(screen.getByRole("menuitem", { name: /Finn Specimen/ }));
  expect(field("Subject").value).toBe("RE: Ines Demo");
  const to = screen.getByRole("combobox", { name: /^To/ });
  change(to, "lab");
  fireEvent.click(await screen.findByRole("option", { name: "lab@example.com" }));
  change(to, "eva@example.com,");
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body?.ToAddress).toBe(
    "ines@example.com, jon@example.com, finn@example.com, lab@example.com, eva@example.com",
  );
});

test("no answer: what one wrote stays, and the same again goes with the same key", async () => {
  sends = [null, { status: 200, body: {} }];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText(/the message may have gone. Press Send again without changing it/);
  expect((await textField()).value).toBe("Hello");
  expect(sentOnes()).toHaveLength(1);
  press("Send");
  await isGone();
  const [first, second, ...others] = sentOnes();
  expect(others).toEqual([]);
  expect(first?.key).toBeTruthy();
  expect(second?.key).toBe(first?.key);
  expect(second?.body).toEqual(first?.body);
});

test("one that may have gone isn't saved as a draft beside it without a question", async () => {
  sends = [null];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText(/may have gone/);
  press("Save");
  await screen.findByRole("dialog", { name: "Save it as a draft too?" });
  press("Don't save");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves().filter(({ path }) => path === "/emailmessages")).toEqual([]);
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Save a draft" }));
  await isGone();
  expect(saves().filter(({ path }) => path === "/emailmessages")).toHaveLength(1);
});

test("no answer to a draft: nothing else is saved before it is known, and the same goes with its key", async () => {
  drafts = 2;
  await open();
  change(await textField(), "Hello");
  press("Save");
  await screen.findByText(/the draft may be saved already/);
  fireEvent.click(screen.getByRole("button", { name: "Save again" }));
  await waitFor(() => expect(saves()).toHaveLength(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Save again" }).getAttribute("aria-busy")).not.toBe("true"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Save again" }));
  await isGone();
  await screen.findByText("Draft saved");
  const [first, ...others] = saves();
  expect(first?.key).toBeTruthy();
  expect(others).toEqual([first, first]);
});

test("changed after that it is another message: it asks first, and goes with a key of its own", async () => {
  sends = [null, { status: 200, body: {} }];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText(/may have gone/);
  change(await textField(), "Hello again");
  press("Send");
  const dialog = await screen.findByRole("dialog", { name: "Send this one too?" });
  within(dialog).getByText(/so it may have gone/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sentOnes()).toHaveLength(1);
  press("Send");
  fireEvent.click(await screen.findByRole("button", { name: "Send this one too" }));
  await isGone();
  const [first, second] = sentOnes();
  expect(second?.key).not.toBe(first?.key);
  expect(second?.body?.BodyText).toBe("Hello again");
});

test("refused by the mail service: it says why, and the next try corrects the same message", async () => {
  sends = [{ status: 200, body: { SentOrReceived: "SendFailed", FailReason: "No such address", HtmlType: "Regular" } }];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText("Not sent. No such address");
  screen.getByRole("heading", { name: "E-mail, not sent yet: Ines Demo" });
  sends = [no("address_not_ready")];
  press("Send");
  await screen.findByText(/The address in From has no password or sign-in that works/);
  // Whose address it isn't needs Setup for it.
  expect(screen.getByText(/You need the permission "Setup"/)).toBeTruthy();
  expect((await textField()).value).toBe("Hello");
  expect(sentOnes()[1]?.body).toEqual({ EmailMessageNum: 801, EmailAddressNum: 1, FromAddress: "office@example.com" });
});

test("one's own address is put right over the message without Setup, and what one wrote stays", async () => {
  lists.EmailAddresses = lists.EmailAddresses?.map((one) => ({ ...(one as object), UserNum: 1 })) ?? [];
  sends = [no("address_not_ready")];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText(/you can for your own address/);
  press("Edit Email Address");
  await screen.findByRole("heading", { name: "E-mail address" });
  expect(screen.getByDisplayValue("Hello")).toBeTruthy();
});

test("refused, and then an image is added: the stored message gets its files anew before it goes", async () => {
  sends = [{ status: 200, body: { SentOrReceived: "SendFailed", FailReason: "No such address", HtmlType: "Regular" } }];
  await open({ PatNum: 912, Attach: [{ name: "x-ray.jpg", DocNum: 30 }] });
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText("Not sent. No such address");
  press("Add image");
  fireEvent.click(await screen.findByRole("button", { name: /Card/ }));
  sends = [{ status: 200, body: {} }];
  press("Send");
  await isGone();
  const files = saves().findIndex(({ path }) => path === "/emailmessages/801/Attachments");
  const last = saves().findLastIndex(({ path }) => path === "/emailmessages/Send");
  expect(files).toBeGreaterThan(-1);
  expect(files).toBeLessThan(last);
  expect(saves()[files]?.body).toEqual({
    Attachments: expect.arrayContaining([expect.objectContaining({ DisplayedFileName: "card.jpg", DocNum: 31 })]),
  });
});

test("it may have gone: it can't be changed any more, and goes again only after a question", async () => {
  const doubtful = { SentOrReceived: "SendFailed", IsSendInDoubt: true };
  sends = [
    { status: 200, body: doubtful },
    { status: 200, body: { IsSendInDoubt: false } },
  ];
  await open();
  change(await textField(), "Hello");
  press("Send");
  await screen.findByText(/This message may have been sent/);
  expect(screen.queryByRole("textbox")).toBeNull();
  await expectNoAxeFaults();
  press("Send Again");
  const dialog = await screen.findByRole("dialog", { name: "Send it again?" });
  expect(sentOnes()).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole("button", { name: "Send again" }));
  await isGone();
  expect(sentOnes()[1]?.body).toEqual({ EmailMessageNum: 801, EmailAddressNum: 1, Confirm: ["send_in_doubt"] });
});

test("one that was to go as a Direct message goes unencrypted only after a question", async () => {
  const FailReason = "SentDirect failed with error: made up";
  row = { ...sent, SentOrReceived: "SendFailed", FailReason };
  await open({ EmailMessageNum: 801 });
  await textField();
  press("Send");
  const dialog = await screen.findByRole("dialog", { name: "Send it unencrypted?" });
  await expectNoAxeFaults();
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sentOnes()).toHaveLength(0);
  press("Send");
  fireEvent.click(await screen.findByRole("button", { name: "Send unencrypted" }));
  await isGone();
  expect(sentOnes()).toHaveLength(1);
});

test("a Direct message that may have gone is sent again as one, and its copy is known as one", async () => {
  const FailReason = "SentDirect failed with error: made up";
  row = { ...sent, SentOrReceived: "SendFailed", IsSendInDoubt: true, FailReason };
  sends = [{ status: 200, body: { SentOrReceived: "SendFailed", IsSendInDoubt: true, FailReason } }];
  await open({ EmailMessageNum: 801 });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send Again" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  press("Send Again");
  fireEvent.click(await screen.findByRole("button", { name: "Send again" }));
  await screen.findByText(/Again nobody knows/);
  expect(sentOnes()[0]?.body).toMatchObject({ EmailMessageNum: 801, Direct: true, Confirm: ["send_in_doubt"] });
  press("New Message");
  change(await textField(), "Once more");
  press("Send");
  const dialog = await screen.findByRole("dialog", { name: "Send it unencrypted?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Save");
  await isGone();
  expect(sentOnes()).toHaveLength(1);
  expect(saves().at(-1)?.body).toMatchObject({
    SentOrReceived: "Neither",
    FailReason: "SentDirect failed with error: It was not sent.",
  });
});

const held = { Thumbprint: "0", Subject: "CN=office@example.com", NotAfter: "2028-01-01T00:00:00Z", Purpose: "Both" };

test("with a certificate of its address a message is signed, and comes from the bare address", async () => {
  certificates = [{ ...held, IsValidToday: false }, held];
  (lists.EmailAddresses?.[0] as Record<string, unknown>).SenderAddress = "Example Practice <info@example.com>";
  await open();
  change(await textField(), "Hello");
  await screen.findByText("Signed by office@example.com");
  await expectNoAxeFaults();
  change(field("Subject"), "Hello");
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ Sign: true, FromAddress: "office@example.com" });
  expect(sentOnes()[0]?.body).not.toHaveProperty("Direct");
});

test("without one that is valid it goes unsigned, as it would when that can't be read", async () => {
  certificates = [
    { ...held, IsValidToday: false },
    { ...held, Purpose: "Encryption" },
  ];
  await open();
  change(await textField(), "Hello");
  change(field("Subject"), "Hello");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  expect(screen.queryByText(/^Signed by/)).toBeNull();
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).not.toHaveProperty("Sign");
});

const choose = async (name: string) => {
  press("More for this e-mail");
  return screen.findByRole("menuitem", { name });
};
const withEhr = (...more: unknown[]) => lists.Prefs?.push({ PrefName: "ShowFeatureEhr", ValueString: "1" }, ...more);

test("Direct Message sends it encrypted, to one alone; what the API refuses is said, and nothing is lost", async () => {
  withEhr();
  sends = [
    { status: 422, body: { code: "recipient_not_trusted" } },
    { status: 200, body: { SentOrReceived: "SendFailed", FailReason: "SentDirect failed with error: made up" } },
    { status: 200, body: {} },
  ];
  await open();
  change(await textField(), "Please see");
  change(field("Subject"), "A referral");
  press("CC, BCC");
  const copy = screen.getByRole("combobox", { name: "CC" });
  change(copy, "finn@example.com");
  fireEvent.keyDown(copy, { key: "Enter" });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(await choose("Direct Message"));
  await screen.findByText("Not sent. Multiple recipient addresses not allowed for direct messaging.");
  expect(sentOnes()).toHaveLength(0);
  press("Remove finn@example.com");
  fireEvent.click(await choose("Direct Message"));
  await screen.findByText(/No valid certificate could be located for the address in To/);
  expect(sentOnes()[0]?.body).toMatchObject({ Direct: true, FromAddress: "office@example.com" });
  fireEvent.click(await choose("Direct Message"));
  await screen.findByText(/SentDirect failed with error: made up/);
  // From now on Send asks: it would go unencrypted.
  press("Send");
  const dialog = await screen.findByRole("dialog", { name: "Send it unencrypted?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(await choose("Direct Message"));
  await isGone();
  expect(sentOnes()).toHaveLength(3);
  expect(sentOnes()[2]?.body).toMatchObject({ Direct: true });
});

test("no answer to a Direct message: Send would be another one, unencrypted, and asks", async () => {
  withEhr();
  sends = [null];
  await open();
  change(await textField(), "Please see");
  change(field("Subject"), "A referral");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.click(await choose("Direct Message"));
  await screen.findByText(/No answer came, so the message may have gone/);
  press("Send");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sentOnes()).toHaveLength(1);
});

test("a practice whose way is Direct has that first, and Send behind it; one without EHR is told why not", async () => {
  withEhr({ PrefName: "EmailDefaultSendPlatform", ValueString: "Direct" });
  await open();
  change(await textField(), "Please see");
  change(field("Subject"), "A referral");
  const first = await screen.findByRole("button", { name: "Direct Message" });
  await waitFor(() => expect(first.getAttribute("aria-disabled")).not.toBe("true"));
  await choose("Send");
  fireEvent.click(first);
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ Direct: true });
  cleanup();
  lists.Prefs = [{ PrefName: "EmailDefaultSendPlatform", ValueString: "Direct" }];
  await open();
  await textField();
  screen.getByRole("button", { name: "Send" });
  press("More for this e-mail");
  const entry = await screen.findByRole("menuitem", { name: /^Direct Message/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
});

const closed = (reason: string) => ({
  status: 422,
  body: { code: "cannot_decrypt", errors: [{ field: "reason", code: reason, message: reason }] },
});
const encrypted = {
  ...sent,
  SentOrReceived: "ReceivedEncrypted",
  FromAddress: "drtrial@example.com",
  RecipientAddress: "office@example.com",
  BodyText: "This message is encrypted.",
};

test("an encrypted message is opened; for a sender who isn't trusted one is asked first", async () => {
  row = encrypted;
  decrypts = [closed("untrusted_sender"), closed("untrusted_sender"), { status: 200, body: {} }];
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "Decrypt" }));
  const name = "Add drtrial@example.com to trusted addresses?";
  fireEvent.click(within(await screen.findByRole("dialog", { name })).getByRole("button", { name: "Cancel" }));
  await screen.findByText("Cannot decrypt message from untrusted sender.");
  const tries = () => asked.filter(({ path }) => path.endsWith("/Decrypt")).map(({ body }) => body?.TrustSender);
  expect(tries()).toEqual([false]);
  press("Decrypt");
  const dialog = await screen.findByRole("dialog", { name });
  await expectNoAxeFaults();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add and decrypt" }));
  await screen.findByText("Please see this patient.");
  expect(tries()).toEqual([false, false, true]);
  expect(screen.queryByRole("button", { name: "Decrypt" })).toBeNull();
  // Now it can be sent on.
  fireEvent.click(await choose("Forward"));
  await waitFor(() => expect(field("Subject").value).toMatch(/^FWD: /));
});

test("one that can't be opened says why, and asks nothing about the sender", async () => {
  row = encrypted;
  decrypts = [
    closed("no_certificate"),
    closed("invalid_encryption"),
    { status: 409, body: { code: "no_raw_message" } },
  ];
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "Decrypt" }));
  await screen.findByText(/None of the certificates held for the address it came to opens it/);
  press("Decrypt");
  await screen.findByText(/It may have been encrypted for another certificate/);
  press("Decrypt");
  await screen.findByText(/^Decryption failed\. Email message no longer contains/);
  expect(screen.queryByRole("dialog")).toBeNull();
  press("More for this e-mail");
  const forward = await screen.findByRole("menuitem", { name: /^Forward/ });
  expect(forward.getAttribute("aria-disabled")).toBe("true");
});

test("a draft that a colleague has changed: neither saved nor sent, and what one wrote goes on as a new one", async () => {
  row = { ...sent, SentOrReceived: "Neither", BodyText: "Before" };
  await open({ EmailMessageNum: 801 });
  const text = await textField();
  expect(text.value).toBe("Before");
  row = { ...row, BodyText: "Theirs" };
  change(text, "Mine");
  press("Send");
  await screen.findByText(/This message was changed on another computer since you opened it/);
  expect(saves().map(({ method, match }) => [method, match])).toEqual([["PUT", '"1"']]);
  press("New Message");
  await screen.findByRole("heading", { name: "New e-mail to Ines Demo" });
  expect((await textField()).value).toBe("Mine");
});

test("a template is filled in; what one may not see keeps the message back", async () => {
  await open();
  const text = await textField();
  press("Template");
  fireEvent.click(screen.getByRole("menuitem", { name: "Hello" }));
  fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
  await waitFor(() => expect(text.value).toBe("Hello Ines, [SSN]"));
  expect(field("Subject").value).toBe("For Ines");
  press("Send");
  await screen.findByText(/This text names the Social Security number, which you may not see/);
  expect(sentOnes()).toEqual([]);
});

test("an address on the web goes as one typed it, whatever the old list of short addresses says", async () => {
  lists.Prefs?.push({ PrefName: "RedirectShortURLsFromHQ", ValueString: "example.short/1" });
  await open();
  change(await textField(), "Look at example.short/1");
  press("Send");
  await isGone();
  expect(sentOnes()).toHaveLength(1);
});

test("images of the patient go along, by their number", async () => {
  await open({
    PatNum: 912,
    Subject: "Treatment Plan",
    MsgType: "TreatmentPlan",
    Attach: [{ name: "x-ray.jpg", DocNum: 30 }],
  });
  await textField();
  press("Add image");
  const card = await screen.findByRole("button", { name: /Card/ });
  // A mount can't be attached.
  expect(screen.queryByText("Series")).toBeNull();
  fireEvent.click(card);
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({
    Subject: "Treatment Plan",
    MsgType: "TreatmentPlan",
    Attachments: [
      { DisplayedFileName: "x-ray.jpg", DocNum: 30 },
      { DisplayedFileName: "card.jpg", DocNum: 31 },
    ],
  });
});

test("a file that the page has made and given to the API already goes along under its name", async () => {
  const Attach = [{ name: "Receipt.pdf", ActualFileName: "b/78" }];
  await open({ PatNum: 912, Subject: "Receipt", MsgType: "PaymentReceipt", Attach });
  await textField();
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({
    MsgType: "PaymentReceipt",
    Attachments: [{ DisplayedFileName: "Receipt.pdf", ActualFileName: "b/78" }],
  });
});

test("a text that another page has written stands in it, and that page hears when it went out", async () => {
  const onSent = vi.fn();
  await open({ PatNum: 912, Subject: "Your visit", Text: "Your visit on Monday", onSent });
  expect((await textField()).value).toContain("Your visit on Monday");
  expect(onSent).not.toHaveBeenCalled();
  press("Send");
  await isGone();
  expect(onSent).toHaveBeenCalledOnce();
});

test("a paper that is made already goes along, and whoever made it hears when the message went out with it", async () => {
  sends = [1, 2].map(() => ({ status: 200, body: {} }));
  const onSent = vi.fn();
  const file = new Blob(["%PDF-1.4 a plan"], { type: "application/pdf" });
  const paper = { kind: "Made" as const, of: "plan 5", file, onSent };
  const inputs = { PatNum: 912, Subject: "Treatment Plan", Attach: [{ name: "TreatmentPlan.pdf", paper }] };
  await open(inputs);
  await textField();
  await screen.findByRole("button", { name: "TreatmentPlan.pdf" });
  // It isn't made a second time.
  expect(asked.some(({ path }) => path.startsWith("/app/papers"))).toBe(false);
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ Attachments: [{ DisplayedFileName: "TreatmentPlan.pdf" }] });
  expect(onSent).toHaveBeenCalledTimes(1);
  cleanup();
  await open(inputs);
  await textField();
  fireEvent.click(await screen.findByRole("button", { name: "TreatmentPlan.pdf" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
  press("Send");
  await isGone();
  expect(onSent).toHaveBeenCalledTimes(1);
});

test("to somebody else than the patient; an address that isn't known stays empty", async () => {
  await open({ PatNum: 912, To: "lab@example.com" });
  await screen.findByRole("button", { name: "Remove lab@example.com" });
  screen.getByRole("heading", { name: "New e-mail about Ines Demo" });
  expect(screen.queryByRole("button", { name: "Remove ines@example.com" })).toBeNull();
  cleanup();
  await open({ PatNum: 912, To: "" });
  await textField();
  expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
});

const statement = {
  PatNum: 912,
  Subject: "Statement",
  MsgType: "Statement",
  Attach: [{ name: "Statement.pdf", paper: { kind: "Statement", StatementNum: 5 } }],
} as const;

test("a statement is made as the panel opens and goes along; until then nothing is sent", async () => {
  let isDrawn = (_paper: string) => {};
  papers = [new Promise((done) => (isDrawn = done))];
  await open(statement);
  await textField();
  expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).toBe("true");
  press("Send");
  screen.getByText("Making the paper");
  isDrawn("%PDF-1.4 made up");
  const file = await screen.findByRole("button", { name: "Statement.pdf" });
  expect(sentOnes()).toEqual([]);
  expect(asked.filter(({ path }) => path.startsWith("/app/papers")).map(({ path }) => path)).toEqual([
    "/app/papers/Statements/5",
  ]);
  expect(asked.filter(({ path }) => path === "/emailattaches/Files")).toHaveLength(1);
  fireEvent.click(file);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Show" }));
  await waitFor(() => expect(document.querySelector("iframe")?.title).toContain("Statement.pdf"));
  await expectNoAxeFaults();
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body?.Attachments).toEqual([{ DisplayedFileName: "Statement.pdf", ActualFileName: "b/77" }]);
});

test("a stored sheet goes along as it is stored", async () => {
  papers = ["%PDF-1.4 made up"];
  await open({ PatNum: 912, Attach: [{ name: "Consent.pdf", paper: { kind: "Sheet", SheetNum: 77 } }] });
  await screen.findByRole("button", { name: "Consent.pdf" });
  expect(asked.some(({ path }) => path === "/app/papers/Sheets/77")).toBe(true);
});

test("a deposit slip goes to whom one types, and is about no patient", async () => {
  papers = ["%PDF-1.4 made up"];
  const paper = { kind: "DepositSlip", DepositNum: 30 } as const;
  await open({
    PatNum: null,
    Attach: [{ name: "Deposit slip.pdf", paper }],
    Subject: "Deposit Slip",
    To: "",
    MsgType: "Sheet",
  });
  await screen.findByRole("button", { name: "Deposit slip.pdf" });
  expect(asked.some(({ path }) => path === "/app/papers/Deposits/30")).toBe(true);
  expect(asked.some(({ path }) => path.startsWith("/patients/"))).toBe(false);
});

const address = (EmailAddressNum: number, name: string, UserNum: number | null = null) => ({
  ...{ EmailAddressNum, EmailUsername: `${name}@example.com`, UserNum },
  ...{ SenderAddress: "", CredentialState: "Stored" },
});
const from = async () => {
  await textField();
  return (screen.getByLabelText(/^From/) as HTMLSelectElement).selectedOptions[0]?.text;
};
const nobody = { PatNum: null, To: "", Subject: "Deposit Slip" } as const;

test.each([
  ["about nobody, from the clinic", 4, [], { ...nobody, From: "Clinic" }, "south"],
  ["also when one has an address of one's own", 4, [address(3, "desk", 1)], { ...nobody, From: "Clinic" }, "south"],
  ["at a clinic without an address", 5, [address(3, "desk", 1)], { ...nobody, From: "Clinic" }, "office"],
  ["at the headquarters", 0, [address(3, "desk", 1)], { ...nobody, From: "Clinic" }, "office"],
  ["about nobody, and nothing is said of the clinic", 4, [], nobody, "south"],
  ["the same with an address of one's own", 4, [address(3, "desk", 1)], nobody, "desk"],
  ["to a patient without a clinic", 4, [], { PatNum: 912 }, "office"],
] as const)("whom it goes out from: %s", async (_, clinic, own, inputs, expected) => {
  worksIn = clinic;
  lists.EmailAddresses = [address(1, "office"), address(2, "south"), ...own];
  lists.Clinics = [
    { ClinicNum: 4, EmailAddressNum: 2, EmailAliasOverride: "" },
    { ClinicNum: 5, EmailAddressNum: null, EmailAliasOverride: "" },
  ];
  await open(inputs);
  expect(await from()).toBe(`${expected}@example.com`);
});

test("a message about nobody waits until it is known where one works", async () => {
  worksIn = undefined;
  await open({ ...nobody, From: "Clinic" });
  await waitFor(() => expect(asked.some(({ path }) => path.startsWith("/referencedata"))).toBe(true));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(screen.queryByLabelText(/^From/)).toBeNull();
});

test("closing asks nothing for a paper that nobody has added by hand", async () => {
  await open(statement);
  await screen.findByRole("button", { name: "Statement.pdf" });
  press("Close");
  await isGone();
});

test("a paper that fails says why; Retry makes it, and without it one is asked", async () => {
  papers = [{ status: 422, code: "layout_unusable" }, "no paper at all", "%PDF-1.4 made up"];
  await open(statement);
  await screen.findByText(/Statement.pdf isn't attached/);
  press("Send");
  await screen.findByRole("dialog", { name: "Send it without Statement.pdf?" });
  press("Don't send");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Retry");
  await screen.findByText(/What the server answered is no PDF/);
  press("Retry");
  await screen.findByRole("button", { name: "Statement.pdf" });
  expect(screen.queryByText(/isn't attached/)).toBeNull();
  expect(sentOnes()).toEqual([]);
});

test("Reply All goes to everybody who had it, without oneself and each once", async () => {
  row = {
    ...sent,
    SentOrReceived: "Read",
    FromAddress: "Ines Demo <ines@example.com>",
    ToAddress: '"Office" <Office@example.com>, lab@example.com',
    CcAddress: "jon@example.com, LAB@example.com, ines@example.com",
    RecipientAddress: "office@example.com",
  };
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "More for this e-mail" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Reply All" }));
  await screen.findByRole("heading", { name: "Reply to Ines Demo" });
  await textField();
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({
    MsgType: "Reply",
    EmailAddressNum: 1,
    Subject: "RE: Statement",
    ToAddress: "Ines Demo <ines@example.com>, lab@example.com",
    CcAddress: "jon@example.com",
  });
});

test("Forward begins without an address, and takes the files along but for a signature", async () => {
  row = { ...sent, SentOrReceived: "Read", FromAddress: "ines@example.com", RecipientAddress: "office@example.com" };
  attaches = [
    { EmailAttachNum: 1, DisplayedFileName: "card.pdf", ActualFileName: "a/1" },
    { EmailAttachNum: 2, DisplayedFileName: "smime.p7s", ActualFileName: "a/2" },
  ];
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "More for this e-mail" }));
  // Nobody else had it.
  expect((await screen.findByRole("menuitem", { name: /^Reply All/ })).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("menuitem", { name: "Forward" }));
  await screen.findByRole("heading", { name: "Forward" });
  expect((await textField()).value).toContain("On 01/11/2027 10:05 AM ines@example.com sent:\n>Attached.");
  press("Send");
  await screen.findByText("At least one recipient is required.");
  expect(sentOnes()).toEqual([]);
  const to = screen.getByRole("combobox", { name: "To" });
  change(to, "finn@example.com");
  fireEvent.keyDown(to, { key: "Enter" });
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({
    MsgType: "Forward",
    PatNum: 912,
    Subject: "FWD: Statement",
    ToAddress: "finn@example.com",
    Attachments: [{ DisplayedFileName: "card.pdf", ActualFileName: "a/1" }],
  });
});

test("an autograph with HTML isn't in the text: the API adds it", async () => {
  lists.EmailAutographs = [
    { EmailAutographNum: 4, Description: "Logo", EmailAddress: "office@example.com", AutographText: "<b>Example</b>" },
  ];
  await open();
  expect((await textField()).value).toBe("");
  screen.getByText(/The autograph "Logo" has pictures or HTML/);
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ BodyText: "", HtmlType: "Regular", EmailAutographNum: 4 });
});

test("a received message shows as text and nothing else; its answer begins with it", async () => {
  row = {
    ...sent,
    SentOrReceived: "Read",
    FromAddress: "Ines Demo <ines@example.com>",
    RecipientAddress: "office@example.com",
    BodyText: '<p onclick="x()">Thank you</p><img src="https://example.com/a.png"><script>alert(1)</script>',
  };
  attaches = [{ EmailAttachNum: 1, DisplayedFileName: "page.html", ActualFileName: "a/1" }];
  await open({ EmailMessageNum: 801 });
  await screen.findByTitle("The e-mail as it came");
  press("Show the text only");
  const region = await screen.findByRole("region", { name: "Text of the e-mail" });
  expect(region.innerHTML).toBe("Thank you");
  expect(document.querySelector("iframe, img, [onclick]")).toBeNull();
  screen.getByRole("button", { name: "Show as it came" });
  press("page.html");
  await screen.findByText(/This kind of file isn't shown here/);
  expect(document.querySelector("iframe, img")).toBeNull();
  await expectNoAxeFaults();
  press("Reply");
  await screen.findByRole("heading", { name: "Reply to Ines Demo" });
  const text = await textField();
  expect(text.value).toContain("On 01/11/2027 10:05 AM ines@example.com sent:\n>Thank you");
  expect(field("Subject").value).toBe("RE: Statement");
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ MsgType: "Reply", ToAddress: "Ines Demo <ines@example.com>" });
});

test("a formatted draft opens as it was written, and goes out as HTML", async () => {
  giveFrames();
  row = { ...sent, SentOrReceived: "Neither", HtmlType: "Html", BodyText: "<b>Hello</b>\r\nInes" };
  await open({ EmailMessageNum: 801 });
  const box = (await screen.findByLabelText("Plain Text/HTML")) as HTMLTextAreaElement;
  expect(box.value).toBe("<b>Hello</b>\nInes");
  puts = [true];
  change(box, "<b>Hello</b> Ines");
  press("Send");
  await isGone();
  expect(saves()[0]?.body).toMatchObject({ HtmlType: "Html", BodyText: "<b>Hello</b> Ines" });
  expect(sentOnes()[0]?.body).toEqual({
    EmailMessageNum: 801,
    EmailAddressNum: 1,
    FromAddress: "office@example.com",
    HtmlType: "Html",
    HtmlText: "<body>\n\t<p><b>Hello</b> Ines</p>\n</body>",
    AreImagesDownloaded: true,
  });
});

test("a plain one that failed with a formatted autograph goes on as the formatted one that it has become", async () => {
  giveFrames();
  lists.EmailAutographs = [
    { EmailAutographNum: 4, Description: "Logo", EmailAddress: "office@example.com", AutographText: "<b>Example</b>" },
  ];
  sends = [
    {
      status: 200,
      body: { SentOrReceived: "SendFailed", FailReason: "No", HtmlType: "Html", BodyText: "Hi\r\n\r\n<b>Example</b>" },
    },
  ];
  await open();
  change(await textField(), "Hi");
  press("Send");
  await screen.findByText("Not sent. No");
  const box = (await screen.findByLabelText("Plain Text/HTML")) as HTMLTextAreaElement;
  expect(box.value).toBe("Hi\n\n<b>Example</b>");
  sends = [{ status: 200, body: {} }];
  press("Send");
  await isGone();
  // The same message, and the autograph only once.
  expect(sentOnes()[1]?.body).toMatchObject({ EmailMessageNum: 801, HtmlType: "Html" });
  expect(sentOnes()[1]?.body).not.toHaveProperty("EmailAutographNum");
});

test("a formatted one that may have gone: again as it was, or a copy of it", async () => {
  giveFrames();
  row = { ...sent, SentOrReceived: "SendFailed", IsSendInDoubt: true, HtmlType: "Html", BodyText: "<b>Hello</b>" };
  sends = [{ status: 200, body: { IsSendInDoubt: false } }];
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "Send Again" }));
  fireEvent.click(await screen.findByRole("button", { name: "Send again" }));
  await isGone();
  expect(sentOnes()[0]?.body).toEqual({
    EmailMessageNum: 801,
    EmailAddressNum: 1,
    HtmlType: "Html",
    HtmlText: "<body>\n\t<p><b>Hello</b></p>\n</body>",
    AreImagesDownloaded: true,
    Confirm: ["send_in_doubt"],
  });
  row = { ...row, SentOrReceived: "SendFailed", IsSendInDoubt: true };
  press("Open");
  fireEvent.click(await screen.findByRole("button", { name: "New Message" }));
  expect(((await screen.findByLabelText("Plain Text/HTML")) as HTMLTextAreaElement).value).toBe("<b>Hello</b>");
});

test("a picture that a tag names: one that isn't there asks, one of a computer stops the message", async () => {
  giveFrames();
  row = { ...sent, SentOrReceived: "Neither", HtmlType: "RawHtml", BodyText: '<p><img src="gone.png"></p>' };
  await open({ EmailMessageNum: 801 });
  const box = (await screen.findByLabelText("Plain Text/HTML")) as HTMLTextAreaElement;
  press("Send");
  const dialog = await screen.findByRole("dialog", { name: "Send the message anyway?" });
  within(dialog).getByText(/the reader will not see it: gone\.png/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Don't send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  change(box, '<img src="C:\\Pictures\\me.png">');
  press("Send");
  await screen.findByText(/is not in the e-mail pictures: me\.png/);
  expect(sentOnes()).toEqual([]);
});

test("closing asks when something was written, and only then; Save keeps a draft", async () => {
  await open();
  const text = await textField();
  press("Close");
  await isGone();
  press("Open");
  const next = await textField();
  expect(next).not.toBe(text);
  change(next, "Hello");
  press("Close");
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  press("Save");
  await isGone();
  expect(saves().map(({ path, body }) => [path, body?.SentOrReceived, body?.BodyText])).toEqual([
    ["/emailmessages", "Neither", "Hello"],
  ]);
});

test("a message is hidden from a list and shown there again, and nothing else of it changes", async () => {
  puts = [true, true];
  row = { ...sent, HideIn: ["AccountProgNotes"] };
  await open({ EmailMessageNum: 801 });
  const places = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "More for this e-mail" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Show in" }));
    return within(await screen.findByRole("dialog", { name: "Show e-mail in" }));
  };
  const first = await places();
  expect(first.getAllByRole<HTMLInputElement>("checkbox").map(({ checked }) => checked)).toEqual(Array(4).fill(true));
  await expectNoAxeFaults();
  fireEvent.click(first.getByRole("checkbox", { name: "Chart Progress Notes" }));
  fireEvent.click(first.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toMatchObject([
    { method: "PUT", body: { HideIn: ["AccountProgNotes", "ChartProgNotes"] }, match: '"1"' },
  ]);
  expect(Object.keys(saves()[0]?.body ?? {})).toEqual(["HideIn"]);
  await screen.findByText("Not shown in");
  const again = await places();
  fireEvent.click(again.getByRole("checkbox", { name: "Chart Progress Notes" }));
  fireEvent.click(again.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saves()[1]?.body).toEqual({ HideIn: ["AccountProgNotes"] }));
  await waitFor(() => expect(screen.queryByText("Not shown in")).toBeNull());
});

test("hiding what a colleague has changed meanwhile says so and stays open", async () => {
  await open({ EmailMessageNum: 801 });
  fireEvent.click(await screen.findByRole("button", { name: "More for this e-mail" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Show in" }));
  const box = within(await screen.findByRole("dialog", { name: "Show e-mail in" }));
  fireEvent.click(box.getByRole("checkbox", { name: "Email Inbox" }));
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await box.findByText(/^Not saved\./);
  // The message is read again, and the next Save is about that one.
  await waitFor(() => expect(asked.filter(({ path }) => path.startsWith("/emailmessages/801?"))).toHaveLength(2));
  puts = [true];
  fireEvent.click(box.getByRole("button", { name: "Save" }));
  await screen.findByText("Not shown in");
  expect(saves()[1]?.body).toEqual({ HideIn: ["EmailInbox"] });
});

test("without the permission nothing is written; a sent one is read and not deleted", async () => {
  granted = ["ChartModule"];
  await open();
  await screen.findByText(/"Email Send"/);
  expect(screen.queryByRole("textbox")).toBeNull();
  cleanup();
  granted = ["EmailSend"];
  await open({ EmailMessageNum: 801 });
  const remove = await screen.findByRole("button", { name: /^Delete/ });
  expect(remove.getAttribute("aria-disabled")).toBe("true");
  screen.getByText("Fran Dummy");
  cleanup();
  // One that didn't go is written on, and deleting it asks the same. A draft asks nothing.
  row = { ...sent, SentOrReceived: "SendFailed" };
  await open({ EmailMessageNum: 801 });
  await textField();
  expect(screen.getByRole("button", { name: /^Delete/ }).getAttribute("aria-disabled")).toBe("true");
  cleanup();
  row = { ...sent, SentOrReceived: "Neither" };
  await open({ EmailMessageNum: 801 });
  await textField();
  expect(screen.getByRole("button", { name: "Delete" }).getAttribute("aria-disabled")).toBeNull();
});

test("Refresh reads a received one again from what came, and says when that isn't kept", async () => {
  row = { ...sent, SentOrReceived: "Read", FromAddress: "ines@example.com", BodyText: "Broken" };
  await open({ EmailMessageNum: 801 });
  await screen.findByText("Broken");
  const refresh = () => {
    press("More for this e-mail");
    fireEvent.click(screen.getByRole("menuitem", { name: "Refresh" }));
  };
  refresh();
  await screen.findByText("As it came");
  hasRaw = false;
  refresh();
  await screen.findByText("Refreshing failed. Email message no longer contains original raw message.");
  cleanup();
  row = { ...sent };
  await open({ EmailMessageNum: 801 });
  await screen.findByRole("button", { name: "More for this e-mail" });
  press("More for this e-mail");
  expect(screen.queryByRole("menuitem", { name: "Refresh" })).toBeNull();
});

let pageOfFrame = "E-mail";
/** A frame has no document in the tests' browser. */
function giveFrames() {
  const inside = new WeakMap<Element, Document>();
  Object.defineProperty(HTMLIFrameElement.prototype, "contentDocument", {
    configurable: true,
    get(this: HTMLIFrameElement) {
      const before = inside.get(this);
      if (before) return before;
      const doc = document.implementation.createHTMLDocument("");
      // One with an address is the web server's empty page.
      if (this.hasAttribute("src")) doc.title = pageOfFrame;
      inside.set(this, doc);
      return doc;
    },
  });
}
const frameOf = () => screen.getByTitle<HTMLIFrameElement>("The e-mail as it came");

test("a formatted message shows its look at once, in a closed frame, or its text for who wants that", async () => {
  giveFrames();
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  const address = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  row = {
    ...sent,
    SentOrReceived: "Read",
    FromAddress: "ines@example.com",
    BodyText: "Hello there",
    RawEmailIn: [
      "Content-Type: multipart/related; boundary=a",
      "",
      "--a",
      "Content-Type: text/html",
      "",
      "<script>1</script><p>Hello <b>there</b></p><img src='cid:one'><img src='cid:two'><a href='https://out.example/in'>Go</a>",
      "--a",
      "Content-Type: image/png; name=one.png",
      "Content-ID: <one>",
      "Content-Transfer-Encoding: base64",
      "",
      btoa("\x89PNG\r\n\x1a\n"),
      "--a",
      "Content-Type: image/png; name=two.png",
      "Content-ID: <two>",
      "Content-Transfer-Encoding: base64",
      "",
      btoa("<script>1</script>"),
      "--a--",
    ].join("\r\n"),
  };
  await open({ EmailMessageNum: 801 });
  await screen.findByText("Reading the message");
  await waitFor(() => expect(frameOf().contentDocument?.body.innerHTML).toContain("<p>Hello <b>there</b></p>"));
  const inside = frameOf().contentDocument as Document;
  // Each word more here would open something: scripts, forms, downloads, this page's address.
  expect(frameOf().getAttribute("sandbox")).toBe("allow-same-origin");
  expect(frameOf().getAttribute("srcdoc") ?? frameOf().getAttribute("src")).toBeNull();
  expect(inside.querySelectorAll("script, [src], [href], [target]").length).toBe(0);
  expect(screen.queryByText(/on the web|from the web/)).toBeNull();
  press("Show Images");
  await screen.findByText("1 picture can't be shown.");
  expect(Array.from(inside.querySelectorAll("img"), (one) => one.getAttribute("src"))).toEqual(["blob:x", null]);
  // None is on the web, so the frame stays the closed one.
  expect(frameOf().hasAttribute("src")).toBe(false);
  expect(address).toHaveBeenCalledTimes(1);
  // A link says where it leads, and is opened apart and only then.
  const go = () => act(() => inside.querySelector("a")?.click());
  go();
  const first = await screen.findByRole("dialog");
  within(first).getByText("https://out.example/in");
  fireEvent.click(within(first).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(opened).not.toHaveBeenCalled();
  // By keyboard too.
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
  act(() => void inside.querySelector("[role=link]")?.dispatchEvent(enter));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Open" }));
  await waitFor(() => expect(opened).toHaveBeenCalledWith("https://out.example/in", "_blank", "noopener,noreferrer"));
  press("More for this e-mail");
  fireEvent.click(screen.getByRole("menuitem", { name: "Raw Message" }));
  expect((await screen.findByLabelText("Raw Message")).textContent).toContain("Content-ID: <one>");
  // The choice holds for the next message, for which nothing long is read then, and ends with the session.
  press("Show the text only");
  await screen.findByText("Hello there");
  cleanup();
  asked = [];
  await open({ EmailMessageNum: 801 });
  await screen.findByText("Hello there");
  expect(asked.filter(({ path }) => path.includes("WithRaw=true"))).toEqual([]);
  press("Show as it came");
  await waitFor(() => expect(frameOf()).toBeTruthy());
  press("Show the text only");
  cleanup();
  setSession({ ...session, SessionId: "next" } as never);
  await open({ EmailMessageNum: 801 });
  await waitFor(() => expect(frameOf()).toBeTruthy());
  opened.mockRestore();
  address.mockRestore();
});

test("the pictures on the web are fetched after Show Images alone, in a frame that knows only them", async () => {
  giveFrames();
  const address = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  const logo = btoa("\x89PNG\r\n\x1a\n");
  const html = `<p>News</p><img src='data:image/png;base64,${logo}'><img src='https://out.example/p?ann'><img src='//cdn.example/q' srcset='https://else.example/2x 2x'><img src='http://out.example/r'><img src='https://10.0.0.1/s'>`;
  row = {
    ...sent,
    SentOrReceived: "Read",
    FromAddress: "news@example.com",
    BodyText: "News",
    RawEmailIn: `Content-Type: text/html\n\n${html}`,
  };
  const come = async () => {
    await open({ EmailMessageNum: 801 });
    await waitFor(() => expect(frameOf().contentDocument?.body.innerHTML).toContain("<p>News</p>"));
    return frameOf();
  };
  const sources = (frame: HTMLIFrameElement) =>
    Array.from(frame.contentDocument?.querySelectorAll("img") ?? [], (one) => one.getAttribute("src"));

  const closed = await come();
  expect([closed.hasAttribute("src"), ...sources(closed)]).toEqual([false, null, null, null, null, null]);
  screen.getByText(
    /^It also fetches 2 pictures from the web\. Whoever sent the message then learns that it was opened/,
  );
  screen.getByText(/^2 pictures on the web aren't fetched/);
  press("Show Images");
  await waitFor(() => expect(frameOf()).not.toBe(closed));
  const frame = frameOf();
  expect(["src", "sandbox", "credentialless"].map((name) => frame.getAttribute(name))).toEqual([
    "/message-frame",
    "allow-same-origin",
    "",
  ]);
  fireEvent.load(frame);
  await waitFor(() =>
    expect(sources(frame)).toEqual(["blob:x", "https://out.example/p?ann", "https://cdn.example/q", null, null]),
  );
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Show Images/ })).toBeNull());
  expect(frame.contentDocument?.querySelector("[srcset], [href]")).toBeNull();
  expect(frame.contentDocument?.head.querySelector("meta")?.content).toBe(
    "default-src 'none'; img-src blob: https://out.example https://cdn.example; base-uri 'none'; form-action 'none'",
  );
  // One that doesn't come.
  const last = frame.contentDocument?.querySelectorAll("img")[2] as HTMLImageElement;
  act(() => void last.dispatchEvent(new Event("error")));
  await screen.findByText("1 picture can't be shown.");

  // It holds for this opening alone.
  cleanup();
  const again = await come();
  expect([again.hasAttribute("src"), ...sources(again)]).toEqual([false, null, null, null, null, null]);
  // And where the web server has no such page, the closed frame stays, with what came inside.
  pageOfFrame = "Another page";
  press("Show Images");
  await waitFor(() => expect(frameOf()).not.toBe(again));
  fireEvent.load(frameOf());
  pageOfFrame = "E-mail";
  await screen.findByText("The pictures on the web can't be fetched now.");
  await waitFor(() => expect(sources(frameOf())).toEqual(["blob:x", null, null, null, null]));
  expect(frameOf().hasAttribute("src")).toBe(false);
  address.mockRestore();
});

test("one without a plain part is answered by its formatted one; without either the panel says so", async () => {
  giveFrames();
  row = {
    ...sent,
    SentOrReceived: "Read",
    BodyText: "",
    RawEmailIn: "Content-Type: text/html\n\n<p>Only <i>this</i></p>",
  };
  await open({ EmailMessageNum: 801 });
  await waitFor(() => expect(frameOf().contentDocument?.body.innerHTML).toBe("<p>Only <i>this</i></p>"));
  press("Reply");
  expect(((await screen.findByLabelText("Text")) as HTMLTextAreaElement).value).toContain(">Only this");
  cleanup();
  row = { ...row, BodyText: "Plain", RawEmailIn: "Subject: x\n\nPlain" };
  await open({ EmailMessageNum: 801 });
  await screen.findByText("Plain");
  // That is as it should be, so there is nothing to say or to press.
  expect(screen.queryByText(/Nothing in this message is formatted/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  cleanup();
  row = { ...row, RawEmailIn: "" };
  await open({ EmailMessageNum: 801 });
  await screen.findByText("Plain");
  await screen.findByText("Email message no longer contains original raw message.");
});

// ---- Formatted text --------------------------------------------------------------------------------------------------------------------

const markup = async () => (await screen.findByLabelText("Plain Text/HTML")) as HTMLTextAreaElement;
const preview = () => screen.getByTitle<HTMLIFrameElement>("Preview").contentDocument?.body.innerHTML ?? "";
const mark = (box: HTMLTextAreaElement, words: string) => {
  const from = box.value.indexOf(words);
  box.setSelectionRange(from, from + words.length);
};

test("a formatted template is filled in as formatted text and goes out as HTML, within the master template", async () => {
  giveFrames();
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  lists.Prefs?.push({ PrefName: "EmailMasterTemplate", ValueString: "<html><style>p{}</style>@@@body@@@</html>" });
  const news = lists.EmailTemplates?.[1] as Record<string, unknown>;
  news.BodyText = "<b>For [NameF]</b>\r\n[[img:logo.png]]";
  await open();
  await textField();
  press("Template");
  fireEvent.click(screen.getByRole("menuitem", { name: "News" }));
  fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
  const box = await markup();
  expect(box.value).toBe("<b>For Ines</b>\n[[img:logo.png]]");
  await waitFor(() => expect(preview()).toContain('src="blob:x"'));
  await expectNoAxeFaults();
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({
    HtmlType: "Html",
    BodyText: "<b>For Ines</b>\r\n[[img:logo.png]]",
    HtmlText:
      '<html><style>p{}</style><body>\n\t<p><b>For Ines</b></p>\n\t<p><img src="logo.png"></img></p>\n</body></html>',
    AreImagesDownloaded: true,
  });
  expect(sentOnes()[0]?.body).not.toHaveProperty("EmailAutographNum");
});

test("a template whose picture is gone isn't taken", async () => {
  (lists.EmailTemplates?.[1] as Record<string, unknown>).BodyText = "<b>News</b>[[img:gone.png]]";
  await open();
  const text = await textField();
  press("Template");
  fireEvent.click(screen.getByRole("menuitem", { name: "News" }));
  fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
  await screen.findByText("gone.png could not be found.");
  expect(text.value).toBe("\n\nExample Dental Practice");
});

test("Edit HTML takes the text as it is; marks, a link and a picture go where the cursor is; Edit Text goes back", async () => {
  giveFrames();
  await open();
  change(await textField(), "*One <two>\nThree");
  press("Edit HTML");
  let box = await markup();
  expect(box.value).toBe("{{nbsp}}*One &<two&>\nThree");
  press("Edit Text");
  expect((await textField()).value).toBe("*One <two>\nThree");
  press("Edit HTML");
  box = await markup();
  mark(box, "Three");
  press("Bold");
  expect(box.value).toBe("{{nbsp}}*One &<two&>\n<b>Three</b>");
  expect(screen.getByRole("button", { name: "Edit Text" }).getAttribute("aria-disabled")).toBe("true");
  mark(box, "One");
  press("Ext Link");
  const dialog = await screen.findByRole("dialog");
  expect((within(dialog).getByLabelText("Display Text") as HTMLInputElement).value).toBe("One");
  change(within(dialog).getByLabelText("URL"), "https://www.example.com");
  fireEvent.click(within(dialog).getByRole("button", { name: "Insert" }));
  await waitFor(() => expect(box.value).toContain('*<a href="https://www.example.com">One</a>'));
  box.setSelectionRange(box.value.length, box.value.length);
  press("Image");
  fireEvent.click(await screen.findByRole("button", { name: /team\.jpg/ }));
  expect(box.value).toMatch(/<\/b>\[\[img:team\.jpg\]\]$/);
  await waitFor(() => expect(preview()).toContain("<b>Three</b>"));
  // What is half written has no look, and isn't sent or kept.
  change(box, `${box.value}<i>`);
  await screen.findByText(/Not yet as it stands above. Line 2: this mark has no end: <i>/);
  expect(preview()).toContain("<b>Three</b>");
  press("Save");
  await screen.findByText("Not saved. Line 2: this mark has no end: <i>");
  press("Send");
  expect((await markup()).getAttribute("aria-invalid")).toBe("true");
  change(box, "<b>x</b>[[img:gone.png]]");
  press("Save");
  await screen.findByText("Not saved. Not allowed to save because image does not exist: gone.png");
  expect(saves()).toEqual([]);
  change(box, "<b>x</b>");
  press("Save");
  await isGone();
  expect(saves()[0]?.body).toMatchObject({ HtmlType: "Html", BodyText: "<b>x</b>", SentOrReceived: "Neither" });
});

test("a table is written in its own place", async () => {
  giveFrames();
  await open();
  change(await textField(), "");
  press("Edit HTML");
  press("Table");
  change(await screen.findByLabelText("Heading of column 1"), "Day");
  const first = screen.getByLabelText("Column 1, row 1");
  // Nothing goes out while it is open.
  expect(screen.getByRole("button", { name: "Send" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.focus(first);
  fireEvent.paste(first, { clipboardData: { getData: () => "Monday\t9\r\nTuesday\t10\r\n" } });
  press("Delete column");
  press("Add row");
  change(screen.getByLabelText("Column 1, row 2"), "<b>");
  press("Save table");
  await screen.findByText("The cell at column 1, row 2 is invalid: this mark has no end: <b>");
  await expectNoAxeFaults();
  press("Delete row");
  press("Save table");
  const box = await markup();
  const table = '{|\n!Width="100"|Heading2!!Width="100"|Heading3\n|-\n|9||\n|-\n|10||\n|}';
  expect(box.value).toBe(table);
  // Typing in it is refused, a double click opens it.
  box.setSelectionRange(8, 8);
  const typing = new InputEvent("beforeinput", { inputType: "insertText", data: "x", cancelable: true });
  act(() => void box.dispatchEvent(typing));
  expect(typing.defaultPrevented).toBe(true);
  await screen.findByText(/Direct editing of tables is not allowed here/);
  fireEvent.doubleClick(box);
  await screen.findByLabelText("Column 2, row 2");
  press("Delete table");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect((await markup()).value).toBe("");
});

test("whole HTML goes as it is, without the master template", async () => {
  giveFrames();
  await open();
  await textField();
  press("Edit HTML");
  fireEvent.click(screen.getByLabelText("Use Raw HTML (don't use master template)"));
  expect(screen.getByRole("button", { name: "Table" }).getAttribute("aria-disabled")).toBe("true");
  change(await markup(), "<html><p>One<br>two</html>");
  press("Send");
  await isGone();
  expect(sentOnes()[0]?.body).toMatchObject({ HtmlType: "RawHtml", BodyText: "<html><p>One<br>two</html>" });
  expect(sentOnes()[0]?.body).not.toHaveProperty("HtmlText");
});

test("a formatted one that was sent shows as it went out", async () => {
  giveFrames();
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
  row = { ...sent, HtmlType: "Html", BodyText: "<h1>News</h1>[[img:logo.png]]" };
  await open({ EmailMessageNum: 801 });
  await waitFor(() =>
    expect(frameOf().contentDocument?.body.innerHTML).toContain('<h1>News</h1>\n\t<p><img src="blob:x">'),
  );
  press("Show the text only");
  await screen.findByText(/News/);
});

test("a picture from this computer whose name is in use gets another name", async () => {
  giveFrames();
  await open();
  await textField();
  press("Edit HTML");
  press("Image");
  const input = await screen.findByLabelText("Pictures to import");
  fireEvent.change(input, { target: { files: [new File(["x"], "logo.png")] } });
  const name = await screen.findByLabelText("New file name.");
  expect((name as HTMLInputElement).value).toBe("logo.png");
  change(name, "logo2.png");
  press("Add");
  await waitFor(() => expect(screen.queryByLabelText("New file name.")).toBeNull());
  expect(asked.filter(({ path }) => path === "/practicefiles/Files")).toHaveLength(2);
});

test("a received message doesn't get a picture of the practice by naming it", async () => {
  giveFrames();
  row = {
    ...sent,
    SentOrReceived: "Read",
    HtmlType: "RawHtml",
    RawEmailIn: "",
    BodyText: '<b>x</b><img src="logo.png">',
  };
  await open({ EmailMessageNum: 801 });
  await waitFor(() => expect(frameOf().contentDocument?.body.innerHTML).toContain("<b>x</b>"));
  expect(asked.filter(({ path }) => path.startsWith("/practicefiles"))).toEqual([]);
});
