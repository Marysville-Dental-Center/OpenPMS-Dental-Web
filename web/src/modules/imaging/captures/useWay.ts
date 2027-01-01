// SPDX-License-Identifier: AGPL-3.0-or-later
// Sends a decision about one image and says what became of it, in the same words wherever it was made: on the card or in a panel.
import { useCallback, useEffect, useRef } from "react";
import type { Capture, CapturePlan, CaptureWay } from "../../../api/captures";
import { planIn } from "../../../api/captures";
import { ask } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { nameOf } from "../../../app/patient";
import { lacksWord } from "../taking/words";
import { useDecisions } from "./deciding";
import { refusalWords, wayWords } from "./words";

export const goneWords =
  "This image isn't waiting any more, or its computer isn't connected. Somebody else may have decided about it.";

/** Somebody whom the page doesn't have yet, as the one who was kept when two patients were merged. */
async function nameFor(PatNum: number): Promise<string> {
  const number = `#${PatNum}`;
  try {
    const Body = { PatNums: [PatNum], IncludeInactive: true, IncludeArchived: true, AllClinics: true };
    const row = (await ask("searchPatients", { Body })).data.Items[0];
    return row ? `${nameOf(row)} (${number})` : number;
  } catch {
    return number;
  }
}

export interface Sent {
  /** Nothing more is to be done with it here. */
  isOver: boolean;
  /** Why it still waits. */
  trouble?: string;
  /** Where it would go now. */
  plan?: CapturePlan | undefined;
}

export function useWay(capture: Capture): (sent: CaptureWay, name: string) => Promise<Sent | null> {
  const { decide } = useDecisions();
  const tell = useTell();
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  return useCallback(
    async (sent, name) => {
      const outcome = await decide(capture, sent);
      // Another one is still under way: this one wasn't sent.
      if (!outcome) return null;
      const stays = (trouble: string, plan?: CapturePlan): Sent => {
        // Who has left the page hears it there.
        if (!isHere.current) tell({ kind: "danger", text: `Unassigned captures: ${trouble}` });
        return { isOver: false, trouble, plan };
      };
      switch (outcome.is) {
        case "Filed": {
          const asked = sent.way === "Reassign" ? sent.given.PatNum : capture.PatNum;
          const isKept = outcome.PatNum !== asked;
          const whose = isKept ? await nameFor(outcome.PatNum) : name;
          const merged = isKept ? `${name} was merged into another chart. ` : "";
          const text = `${merged}The image is in the chart of ${whose}.`;
          if (outcome.LacksWord) tell({ kind: "warning", text: `${text} It is incomplete. ${lacksWord}` });
          else tell({ kind: "done", text });
          return { isOver: true };
        }
        case "Discarded":
          tell({ kind: "done", text: "The image is discarded. The reason stands in the audit trail." });
          return { isOver: true };
        case "Elsewhere":
          return { isOver: true };
        case "Gone":
          return stays(goneWords);
        case "Lost":
          return stays(
            `No sure answer came to "${wayWords[sent.way].name}". The image may be ${wayWords[sent.way].done} already.`,
          );
        case "Refused":
          return stays(refusalWords(outcome.error), planIn(outcome.error));
      }
    },
    [capture, decide, tell],
  );
}
