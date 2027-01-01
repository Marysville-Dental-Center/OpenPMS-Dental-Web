// SPDX-License-Identifier: AGPL-3.0-or-later
// On the page of a claim that waits for its seat: why, and the three things one can do about it.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk, useChoose } from "../../../ui/Dialog";
import type { Lists } from "../lists";
import type { Data } from "./claim-rows";
import type { useClaimSaves } from "./saves";
import { noSeat, prepDateQuestion, seatChoices, seatText } from "./seat";

type Saves = ReturnType<typeof useClaimSaves>;
type What = "wait" | "prep" | "seat";

export function SeatBar({
  data,
  lists,
  blocked,
  saves,
  onFailed,
}: {
  data: Data;
  lists: Lists;
  blocked: Blocked;
  saves: Pick<Saves, "waitForSeat" | "release">;
  onFailed: (error: unknown) => void;
}) {
  const ask = useAsk();
  const choose = useChoose();
  const tell = useTell();
  const [busy, setBusy] = useState<What | null>(null);
  const { lists: users } = useLists("Userods");
  const says = seatText(data, lists, (one) => users?.Userods.find(({ UserNum }) => UserNum === one)?.UserName);
  if (!says) return null;
  if (!says.isWaiting) return <Bar kind="info">{says.text}</Bar>;
  const run = async (
    what: What,
    work: () => Promise<{ ok: true } | { ok: false; error: unknown } | null>,
    done: string,
  ) => {
    if (busy) return;
    setBusy(what);
    try {
      const saved = await work();
      if (saved?.ok) tell({ kind: "done", text: done });
      else if (saved) onFailed(saved.error);
    } catch (error) {
      onFailed(error);
    } finally {
      setBusy(null);
    }
  };
  const wait = () => run("wait", saves.waitForSeat, "The claim goes on waiting for its seat.");
  const onPrepDate = () =>
    run(
      "prep",
      async () => {
        const title = "Send on the preparation date?";
        const isSure = await ask({ title, text: prepDateQuestion, yes: "Send on Prep Date", isCareful: true });
        return isSure ? saves.release({ On: "PrepDate" }) : null;
      },
      "The claim waits to be sent, dated on the preparation day.",
    );
  /** Read now: a seat may have been completed since the page was opened. */
  const onSeat = () =>
    run(
      "seat",
      async () => {
        const Query = { Parts: ["SeatProcedures" as const] };
        const now = await askApi("getClaimEdit", { Path: { ClaimNum: data.ClaimNum }, Query });
        const seats = now.data.SeatProcedures ?? [];
        if (seats.length === 0) {
          tell({ kind: "info", text: noSeat(data) });
          return null;
        }
        const text = "On which completed seat procedure is the claim dated?";
        const chosen = await choose({
          title: "Date on Seat",
          text,
          choices: seatChoices(seats, lists),
          isCareful: true,
        });
        return chosen === null ? null : saves.release({ On: "Seat", SeatProcNum: Number(chosen) });
      },
      "The claim is dated on the seat, and waits to be sent.",
    );
  return (
    <Bar
      kind="warning"
      actions={
        <>
          <Button busy={busy === "wait"} onPress={() => void wait()} {...blocked}>
            Keep Waiting
          </Button>
          <Button busy={busy === "prep"} onPress={() => void onPrepDate()} {...blocked}>
            Send on Prep Date
          </Button>
          <Button busy={busy === "seat"} onPress={() => void onSeat()} {...blocked}>
            Date on Seat...
          </Button>
        </>
      }
    >
      {says.text}
    </Bar>
  );
}
