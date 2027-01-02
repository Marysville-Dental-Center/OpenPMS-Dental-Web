// SPDX-License-Identifier: AGPL-3.0-or-later
// A form that the patient didn't sign: what they are asked, what the staff reads afterwards, and the mark that it keeps. For sheets and eForms.
import { Button } from "../../../ui/Button";
import { Dialog, type Question } from "../../../ui/Dialog";
import { Mark } from "../../../ui/Mark";
import styles from "./Fill.module.css";

/** It stands where the patient is, as all questions of the staff's page are hidden then. */
export function AskToSign({ onSign, onGiveBack }: { onSign: () => void; onGiveBack: () => void }) {
  return (
    <Dialog
      title="You haven't signed yet"
      onClose={onSign}
      buttons={
        <>
          <Button onPress={onGiveBack}>Give it back unsigned</Button>
          <Button isFirst onPress={onSign}>
            Sign
          </Button>
        </>
      }
    >
      Please sign in the box. If you don't want to sign, you can give it back as it is.
    </Dialog>
  );
}

/** What the staff reads when they have the form again. `empty`: the patient's box, when nobody has signed for them. */
export function givenBack(empty: string | null, boxes: string): { kind: "warning" | "done"; text: string } {
  const text =
    empty === null
      ? "The patient has filled it in, and it is saved."
      : "The patient hasn't signed it, and gave it back so. What they filled in is saved.";
  return { kind: empty === null ? "done" : "warning", text: [text, boxes].filter(Boolean).join(" ") };
}
/** Beside the name of a stored form. An empty box of somebody else, or for another visit, is only told. */
export const Signatures = ({ empty, boxes }: { empty: string | null; boxes: string }) => (
  <>
    {empty !== null && <Mark kind="attention">Not signed by the patient</Mark>}
    {boxes && <span className={styles.boxes}>{boxes}</span>}
  </>
);

/**
 * A consent that leaves open what it is for, as the tooth, isn't worth much. Some lines may be for somebody else, so it is a question and no wall.
 * `null`: nothing is open.
 */
export const openQuestion = (names: readonly string[], does: string): Question | null =>
  names.length === 0
    ? null
    : {
        title: "Empty in this consent",
        text: `${names.join(", ")}: nothing is entered there. ${does} anyway?`,
        yes: `${does} anyway`,
        no: "Go back",
        isCareful: true,
      };
