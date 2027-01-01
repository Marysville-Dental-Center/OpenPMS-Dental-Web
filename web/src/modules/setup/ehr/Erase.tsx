// SPDX-License-Identifier: AGPL-3.0-or-later
// Delete at the foot of a panel: it asks, and says what went wrong.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";

export function Erase({
  title,
  text,
  remove,
  onDone,
}: {
  title: string;
  text: string;
  remove: () => Promise<string | null>;
  onDone: () => void;
}) {
  const ask = useAsk();
  const [fault, setFault] = useState("");
  const erase = async () => {
    if (!(await ask({ title, text, yes: "Delete", isDanger: true }))) return;
    const wrong = await remove();
    if (wrong) setFault(wrong);
    else onDone();
  };
  return (
    <>
      {fault && <span role="alert">{fault}</span>}
      <Button kind="danger" onPress={() => void erase()}>
        Delete
      </Button>
    </>
  );
}
