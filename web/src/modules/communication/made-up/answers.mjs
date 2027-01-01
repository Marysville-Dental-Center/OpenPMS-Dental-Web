// SPDX-License-Identifier: AGPL-3.0-or-later
// Communication, the commlog panel and e-mails for the made-up web server (dev/world.mjs).
import { File, patterns, refuse } from "../../../../dev/world.mjs";
import { communicationAnswers, lists } from "./communication.mjs";

export { lists };
export const rights = [
  "CallRecordingListen",
  "CommContacts",
  "CommlogCreate",
  "CommlogEdit",
  "EmailMessageDelete",
  "EmailSend",
  "TextMessageSend",
  "TextMessageView",
];
export const looks = [
  ...[912, 1204, 105].map((number) => `/patients/${number}/communication`),
  "/email",
  "/email?box=sent",
  "/email?address=2",
];

/** Once it is there, each step is true. */
const click = (within, words) => `(() => {
  const one = [...document.querySelectorAll(${JSON.stringify(within)})].find((b) => b.textContent.includes(${JSON.stringify(words)}));
  one?.click();
  return Boolean(one);
})()`;
/** A list takes the mouse when it goes down. */
const pressRow = (words, more = "") => `(() => {
  const one = [...document.querySelectorAll("[data-row]")].find((row) => row.textContent.includes(${JSON.stringify(words)}));
  one?.querySelector("[data-column=from]")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", button: 0, ${more} }));
  window.dispatchEvent(new PointerEvent("pointerup"));
  return Boolean(one);
})()`;
const received = [click("main li button", "Re: Statement"), `Boolean(document.querySelector("aside section"))`];
/** The formatted template, in a message that answers another. */
const newsletter = [
  ...received,
  click("aside footer button", "Reply"),
  click("aside button", "Template"),
  click("[role=menuitem]", "Newsletter"),
  click("dialog button", "Replace"),
  `[...(document.querySelector("aside iframe")?.contentDocument.images ?? [])].some((one) => one.naturalWidth === 120)`,
];
const onlyFromHere = `[...performance.getEntriesByType("resource"), ...document.querySelector("aside iframe").contentWindow.performance.getEntriesByType("resource")].every(({ name }) => name.startsWith(location.origin) || name.startsWith("blob:"))`;
export const opened = [
  {
    name: "The text of an e-mail that came",
    address: "/patients/912/communication",
    steps: [...received, click("aside button", "Show the text only")],
  },
  {
    name: "A formatted e-mail with pictures on the web, before Show Images",
    address: "/patients/912/communication",
    steps: [
      ...received,
      `document.querySelector("aside")?.textContent.includes("It also fetches 1 picture from the web")`,
    ],
  },
  {
    name: "A formatted e-mail as it came",
    address: "/patients/912/communication",
    steps: [
      ...received,
      `document.querySelector("aside iframe")?.contentDocument.body.textContent.includes("Hello from Ines")`,
      `document.querySelector("aside iframe").contentDocument.URL === "about:blank" && ${onlyFromHere}`,
      click("aside button", "Show Images"),
      `document.querySelector("aside iframe")?.contentDocument.images[0]?.naturalWidth === 120`,
      // Nothing of it ran, its frame is where it was, and but for the picture on the web nothing was fetched from elsewhere.
      `(() => {
        const { contentDocument: inside, contentWindow: frame } = document.querySelector("aside iframe");
        const fetched = [...performance.getEntriesByType("resource"), ...frame.performance.getEntriesByType("resource")];
        return (
          document.title !== "taken" &&
          inside.URL === location.origin + "/message-frame" &&
          !inside.querySelector("script, form, input, [onerror], [href], [action], [target]") &&
          fetched.every(
            ({ name }) =>
              name.startsWith(location.origin) || name.startsWith("blob:") || name === "https://news.example/seen.png",
          )
        );
      })()`,
    ],
  },
  {
    name: "A message beside the inbox",
    address: "/email",
    steps: [pressRow("Photos before the visit"), `Boolean(document.querySelector("aside section"))`],
  },
  {
    name: "Several in the inbox, and where they show",
    address: "/email",
    steps: [
      pressRow("Photos before the visit"),
      pressRow("Re: Statement", "ctrlKey: true"),
      click("[data-foot] button", "Show in"),
      `Boolean(document.querySelector("dialog input"))`,
    ],
  },
  {
    name: "Files of an e-mail for the patient's images",
    address: "/email",
    steps: [
      pressRow("Re: Statement"),
      click("aside button", "Save to Images"),
      `(() => {
        const one = [...document.querySelectorAll("aside button")].find((b) => b.textContent === "Import 2 files");
        one?.scrollIntoView({ block: "center" });
        return Boolean(one);
      })()`,
    ],
  },
  {
    name: "Whose files those of an e-mail are",
    address: "/email",
    steps: [
      pressRow("Photos before the visit"),
      click("aside button", "Save to Images"),
      `Boolean([...document.querySelectorAll("aside button")].find((b) => b.textContent === "Continue"))`,
    ],
  },
  {
    name: "Sending on an e-mail",
    address: "/patients/912/communication",
    steps: [
      ...received,
      click("aside footer button", "More for this e-mail"),
      click("[role=menuitem]", "Forward"),
      `Boolean(document.querySelector("aside textarea"))`,
    ],
  },
  {
    name: "An encrypted e-mail whose sender isn't trusted yet",
    address: "/email",
    steps: [
      pressRow("drdemo@example.com"),
      click("aside button", "Decrypt"),
      `Boolean(document.querySelector("dialog")?.textContent.includes("trusted addresses"))`,
    ],
  },
  {
    name: "Writing a formatted e-mail",
    address: "/patients/912/communication",
    steps: [...newsletter, click("aside button", "Image"), `document.querySelectorAll("aside ul img").length === 3`],
  },
  {
    name: "What becomes of a formatted e-mail",
    address: "/patients/912/communication",
    steps: [
      ...newsletter,
      `(() => {
        document.querySelector("aside iframe").scrollIntoView({ block: "center" });
        return true;
      })()`,
    ],
  },
  {
    name: "A table in a formatted e-mail",
    address: "/patients/912/communication",
    steps: [
      ...newsletter,
      `(() => {
        const box = document.querySelector("aside textarea");
        box.setSelectionRange(box.value.indexOf("Monday"), box.value.indexOf("Monday"));
        return box.value.includes("Monday");
      })()`,
      click("aside button", "Table"),
      `(() => {
        const cells = document.querySelector("aside table");
        cells?.scrollIntoView({ block: "center" });
        return Boolean(cells);
      })()`,
    ],
  },
];

export const begin = ({ patients, change }) =>
  patterns(communicationAnswers(patients, refuse, change, (type, bytes) => new File(type, bytes)));
