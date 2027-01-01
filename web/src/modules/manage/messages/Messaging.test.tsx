// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt } from "../testing";

giveSizes();
const card = async (name: string) => within(await screen.findByRole("region", { name }));
const create = "POST /sigmessages";

test("a message that stands ready goes out with one click, and the choice is taken back", async () => {
  const { of } = openAt("/manage");
  const messaging = await card("Messaging");
  const to = within(await messaging.findByRole("group", { name: "To" }));
  fireEvent.click(to.getByRole("button", { name: "Assistant" }));
  fireEvent.click(messaging.getByRole("button", { name: "OK" }));
  await screen.findByText("The message is sent.");
  expect(of(create).map(({ body }) => body)).toEqual([
    { SigText: "", ToUser: "Assistant", SigElementDefNumUser: 2, SigElementDefNumMsg: 26 },
  ]);
  expect(to.getByRole("button", { name: "Assistant" }).getAttribute("aria-pressed")).toBe("false");
  const history = await card("Message History");
  await history.findByText("OK");
  await expectNoAxeFaults(document.body);
});

test("nothing typed is no message; what couldn't be sent stays", async () => {
  const { of, office } = openAt("/manage");
  const messaging = await card("Messaging");
  fireEvent.click(await messaging.findByRole("button", { name: "Send Message" }));
  await messaging.findByText("Please type in a message first.");
  expect(of(create)).toHaveLength(0);
  const field = messaging.getByRole("textbox", { name: "Message" }) as HTMLInputElement;
  fireEvent.change(field, { target: { value: "Carla Model is in Op 1" } });
  office.instead = ({ name }) => {
    if (name === create) throw new Lost();
  };
  fireEvent.click(messaging.getByRole("button", { name: "Send Message" }));
  await screen.findByText(/^No answer came, so the message may be saved already\./);
  expect(field.value).toBe("Carla Model is in Op 1");
  expect(of(create)).toHaveLength(1);
});

test("a light: what lit it is acknowledged up to when it was read, and one that is off sends its message", async () => {
  const { of } = openAt("/manage");
  const lights = within(await screen.findByRole("list", { name: "Lights" }));
  fireEvent.click(lights.getByRole("button", { name: /PtReady.*on since 9:08 AM/ }));
  await lights.findByRole("button", { name: /PtReady.*off/ });
  expect(of("POST /sigmessages/AckButton")[0]?.body).toEqual({ ButtonIndex: 3, DateTime: "2027-01-12T09:12:04-08:00" });
  fireEvent.click(lights.getByRole("button", { name: /Op 2.*off/ }));
  await lights.findByRole("button", { name: /Op 2.*on since/ });
  expect(of(create)[0]?.body).toEqual({ SigElementDefNumMsg: 22 });
  fireEvent.click(lights.getByRole("button", { name: /Only a light/ }));
  expect(of(create)).toHaveLength(1);
});

test("Ack, and the acknowledged ones of today", async () => {
  const { of } = openAt("/manage");
  const history = await card("Message History");
  fireEvent.click(await history.findByRole("button", { name: "Ack We're behind" }));
  await waitFor(() => expect(history.queryByText("We're behind")).toBeNull());
  expect(of("POST /sigmessages/AckMany")[0]?.body).toEqual({ SigMessageNums: [3] });
  fireEvent.click(history.getByRole("checkbox", { name: "Include Acknowledged" }));
  await history.findByText("We're behind");
  await history.findByText("Carla Model is here");
  const days = history.getByRole("textbox", { name: "Days" });
  fireEvent.change(days, { target: { value: "x" } });
  await history.findByText("Invalid number. Usually 1 or 2.");
});

test("a colleague's message comes by itself", async () => {
  const { messages, hear } = openAt("/manage");
  const history = await card("Message History");
  await history.findByText("We're behind");
  messages.push({ ...messages[2], SigMessageNum: 9, SigElementDefNumMsg: null, SigText: "Door is open" });
  hear("sigmessage.created", { Key: 9 });
  await history.findByText("Door is open");
});
