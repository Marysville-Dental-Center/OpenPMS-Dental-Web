// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { NoticeProvider } from "./notice";
import { useSure } from "./sure";

let stored = { Note: "Sample", etag: "1" };
const gone: (string | null)[] = [];
function Note() {
  const sure = useSure();
  const remove = async () => {
    const now = await sure(
      { title: "Delete this note?", text: "Sample", yes: "Delete", isDanger: true },
      async () => ({ data: stored, etag: stored.etag }),
      ({ Note }) => Note === "Sample",
    );
    if (now) gone.push(now.etag);
  };
  return (
    <button type="button" onClick={() => void remove()}>
      Remove
    </button>
  );
}
const start = () =>
  render(
    <NoticeProvider>
      <AskProvider>
        <Note />
      </AskProvider>
    </NoticeProvider>,
  );

test("a deletion goes with the version that the question was asked about", async () => {
  start();
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  const yes = await screen.findByRole("button", { name: "Delete" });
  // A colleague writes more into it while the question stands.
  stored = { Note: "Sample, and more", etag: "2" };
  fireEvent.click(yes);
  await waitFor(() => expect(gone).toEqual(["1"]));
  // By now it is another one than the page shows: that is said, and nobody is asked.
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await screen.findByText(/^Someone else has changed this just now/);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(gone).toHaveLength(1);
});
