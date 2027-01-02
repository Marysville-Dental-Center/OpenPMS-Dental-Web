// SPDX-License-Identifier: AGPL-3.0-or-later
// What warns of something never goes by one press: it is asked first, beginning at Cancel, and afterwards the page says what went, with Undo.
import { useTell } from "../../app/notice";
import { nameOf, usePatients } from "../../app/patient";
import { useAsk } from "../../ui/Dialog";
import { refusalWords } from "./form";
import type { AnySaved } from "./saves";

export function useTakeAway(PatNum: number) {
  const ask = useAsk();
  const tell = useTell();
  const [own] = usePatients([PatNum]).rows ?? [];
  const of = own ? ` of ${nameOf(own)}` : "";
  const told = (text: string, back?: () => Promise<AnySaved>) =>
    tell({
      kind: "done",
      text,
      ...(back && {
        undo: () =>
          void back().then((saved) =>
            tell(
              saved.ok
                ? { kind: "done", text: "It is there again." }
                : { kind: "danger", text: `It is not back. ${refusalWords(saved.error)}` },
            ),
          ),
      }),
    });
  return {
    /** "the allergy Made-up pills". `under`: where the page Medical still has it. `isErased`: nothing brings it back. */
    mayTake: (what: string, { under, isErased }: { under?: string; isErased?: boolean } = {}): Promise<boolean> =>
      ask({
        title: `Take away ${what}${of}?`,
        text: [
          "It is gone for everybody, on every screen.",
          under && `Only the page Medical still has it, under ${under}.`,
          isErased && "Nothing brings it back.",
        ]
          .filter(Boolean)
          .join(" "),
        yes: "Take away",
        isDanger: true,
      }),
    mayStop: (medication: string): Promise<boolean> =>
      ask({
        title: `Stop ${medication}${of} today?`,
        text: "From tomorrow it is gone for everybody, on every screen. Only the page Medical still has it, under Discontinued.",
        yes: "Stop Today",
        isDanger: true,
      }),
    /** After it is stored. `back` stores what was there before. */
    told,
    /** The same for what was deleted: that doesn't come back. */
    taken: async (name: string, sending: Promise<AnySaved>): Promise<AnySaved> => {
      const saved = await sending;
      if (saved.ok) told(`${name}: taken away.`);
      return saved;
    },
  };
}
