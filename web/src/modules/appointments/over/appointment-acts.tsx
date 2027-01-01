// SPDX-License-Identifier: AGPL-3.0-or-later
// Does what somebody wants done with an appointment, and asks what has to be asked. Nothing is read and nothing is there before that.
import { useEffect, useRef } from "react";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { done, type ToDo, useWanted } from "../act/asked";
import { Printing } from "../act/Printing";
import { useDoing } from "../act/useDoing";

export default function AppointmentActs() {
  const wanted = useWanted();
  // What was left when the page went, as at a new sign-in, is never done afterwards.
  useEffect(done, []);
  if (wanted?.act === "print") return <Printing {...wanted} />;
  return wanted && <Doing wanted={wanted} />;
}

function Doing({ wanted }: { wanted: ToDo }) {
  const tell = useTell();
  const { run, error, dialogs } = useDoing();
  const isBegun = useRef(false);
  useEffect(() => {
    if (isBegun.current) return;
    if (error) {
      const { title, text } = troubleOf(error);
      tell({ kind: "danger", text: `Nothing was done: ${title}. ${text}` });
      done();
    } else if (run) {
      isBegun.current = true;
      void run(wanted).finally(done);
    }
  }, [run, error, wanted, tell]);
  return dialogs;
}
