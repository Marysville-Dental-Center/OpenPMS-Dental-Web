// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { expectNoAxeFaults } from "../ui/testing";
import { newMemory } from "./data";
import { useSigner } from "./Signer";
import { useSave } from "./saving";

const asked: { name: string; headers: Headers; body: unknown }[] = [];
let answers: Record<string, [status: number, body?: unknown]>;
const person = { SignerId: "k1", User: { UserNum: 2, UserName: "Dr. Example" } };
const ways = (more = {}) =>
  [200, { Ways: ["Form", "Windows"], IsNameTyped: true, Users: [], HasSigners: true, ...more }] as [number, unknown];
beforeEach(() => {
  asked.length = 0;
  answers = { "GET /app/signin": ways(), "POST /app/signers": [200, person], "DELETE /app/signers/k1": [204] };
  vi.stubGlobal(
    "fetch",
    async (address: string, { method, headers, body }: { method: string; headers: Headers; body?: string }) => {
      const name = `${method} ${address}`;
      asked.push({ name, headers, body: body && JSON.parse(body) });
      const [status, answer] = answers[name] ?? [500, { code: "test", title: "", status: 500 }];
      return new Response(answer === undefined ? null : JSON.stringify(answer), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  setSession({ SessionId: "s", CsrfToken: "secret", User: { UserNum: 1, UserName: "Fran Dummy" } } as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const changed = vi.fn();
beforeEach(() => void changed.mockClear());
function Box() {
  const { signer, open, clear, used, form } = useSigner(changed);
  const { save } = useSave("signTreatPlan");
  return (
    <main>
      <p>{signer ? `Signer: ${signer.User.UserName}` : "Nobody else"}</p>
      <button type="button" onClick={open}>
        Change User
      </button>
      <button type="button" onClick={clear}>
        Not after all
      </button>
      <button
        type="button"
        onClick={() =>
          void save({ Path: { TreatPlanNum: 4 }, Body: {} }, { etag: '"a"', signers: [null, signer] }).then(
            (done) => done.ok && used(),
          )
        }
      >
        Save
      </button>
      {form}
    </main>
  );
}
const show = () =>
  render(
    <QueryClientProvider client={newMemory()}>
      <Box />
    </QueryClientProvider>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const password = () => screen.getByLabelText("Password") as HTMLInputElement;
const fill = async () => {
  await screen.findByLabelText("Windows account");
  fireEvent.change(screen.getByLabelText("Windows account"), { target: { value: "example" } });
  fireEvent.change(password(), { target: { value: "invented" } });
};
const names = () => asked.map(({ name }) => name);

test("a second person signs in for one save, and the first stays who they are", async () => {
  show();
  press("Change User");
  await fill();
  expect(document.activeElement).toBeTruthy();
  await expectNoAxeFaults();
  // The account of this computer is the other person's.
  expect(screen.queryByRole("button", { name: /Windows account/ })).toBeNull();
  press("Sign in");
  expect(password().value).toBe("");
  await screen.findByText("Signer: Dr. Example");
  expect(changed).toHaveBeenCalledWith(person);
  const sent = asked.find(({ name }) => name === "POST /app/signers");
  expect(sent?.body).toEqual({ UserName: "example", Password: "invented" });
  expect(sent?.headers.get("Openpms-Csrf")).toBe("secret");

  answers["POST /api/v1/treatplans/4/Sign"] = [409, { code: "signature_changed", title: "", status: 409 }];
  press("Save");
  await waitFor(() => expect(names()).toContain("POST /api/v1/treatplans/4/Sign"));
  expect(asked.at(-1)?.headers.get("Openpms-Sign-As")).toBeNull();
  expect(asked.at(-1)?.headers.get("Openpms-Sign-As-2")).toBe("k1");
  // Refused: they needn't sign in again.
  expect(screen.getByText("Signer: Dr. Example")).toBeTruthy();
  answers["POST /api/v1/treatplans/4/Sign"] = [200, {}];
  press("Save");
  await screen.findByText("Nobody else");
  // With the save the web server has ended it.
  expect(names()).not.toContain("DELETE /app/signers/k1");
});

test("who doesn't sign after all is signed out, also when the box goes away", async () => {
  const { unmount } = show();
  press("Change User");
  await fill();
  press("Sign in");
  await screen.findByText("Signer: Dr. Example");
  press("Not after all");
  await screen.findByText("Nobody else");
  await waitFor(() => expect(names().filter((name) => name.startsWith("DELETE"))).toHaveLength(1));
  press("Change User");
  await fill();
  press("Sign in");
  await screen.findByText("Signer: Dr. Example");
  unmount();
  expect(names().filter((name) => name.startsWith("DELETE"))).toHaveLength(2);
});

test("a wrong password says so, and one of several users is chosen", async () => {
  answers["POST /app/signers"] = [401, { code: "sign_in_failed", title: "", status: 401 }];
  show();
  press("Change User");
  await fill();
  press("Sign in");
  await screen.findByText(/name or the password isn't right/);
  expect(password().value).toBe("");
  const Users = [person.User, { UserNum: 5, UserName: "Dr. Sample" }];
  answers["POST /app/signers"] = [409, { code: "several_users", title: "", status: 409, Users }];
  await fill();
  press("Sign in");
  await screen.findByText("Who are you?");
  answers["POST /app/signers"] = [200, person];
  press("Dr. Example");
  await screen.findByText("Signer: Dr. Example");
  expect(asked.at(-1)?.body).toEqual({ UserName: "example", Password: "invented", UserNum: 2 });
});

test("a web server that can't do it yet says so, and asks for no password", async () => {
  answers["GET /app/signin"] = ways({ HasSigners: undefined });
  show();
  press("Change User");
  await screen.findByText(/can't sign in a second person yet/);
  expect(screen.queryByLabelText("Password")).toBeNull();
  press("Close this message");
  answers["GET /app/signin"] = [502, { code: "api_unreachable", title: "", status: 502 }];
  press("Change User");
  await screen.findByText(/can't reach its server/);
});
