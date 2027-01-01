// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, render, screen } from "@testing-library/react";
import { type ComponentType, lazy } from "react";
import { afterEach, expect, test } from "vitest";
import { type Session, setSession } from "../api/client";
import { OverPart } from "./OverPart";

const session = { SessionId: "s", User: { UserNum: 1, UserName: "Fran Dummy" } } as Session;
afterEach(() => {
  cleanup();
  setSession(null);
});

test("a part whose code comes after the session has ended waits for the next one; one that has begun stays", async () => {
  let come: (code: { default: ComponentType }) => void = () => {};
  const Part = lazy(() => new Promise<{ default: ComponentType }>((done) => (come = done)));
  setSession(session);
  render(<OverPart part={Part} />);
  act(() => setSession(null));
  await act(async () => come({ default: () => <p>It asks</p> }));
  expect(screen.queryByText("It asks")).toBeNull();
  await act(async () => setSession(session));
  expect(await screen.findByText("It asks")).toBeTruthy();
  act(() => setSession(null));
  expect(screen.getByText("It asks")).toBeTruthy();
});
