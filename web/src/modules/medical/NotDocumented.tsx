// SPDX-License-Identifier: AGPL-3.0-or-later
// Current Meds Documented, back to No: why they were not. The server says with which code that is recorded, and which reasons there are.
import { useRef } from "react";
import { usePatients } from "../../app/patient";
import { useSave } from "../../app/saving";
import { useToday } from "../../ui/dates";
import { ChoiceField, Fields, NoteField } from "../../ui/Field";
import { Beside, Entry, type Ready } from "./Entry";
import { useForm } from "./form";
import { notDocumentedIn } from "./history";
import { useInfo } from "./saves";

const title = "Current Meds Not Documented";

export function NotDocumentedPanel({ PatNum }: { PatNum: number }) {
  return (
    <Beside PatNum={PatNum} title={title}>
      {(medical) => <Reason PatNum={PatNum} medical={medical} />}
    </Beside>
  );
}

const nothing = () => ({});
/** No reason is chosen. */
const none = -1;

function Reason({ PatNum, medical }: { PatNum: number; medical: Ready }) {
  const today = useToday();
  const info = useInfo(medical);
  const { save: record } = useSave("createEhrNotPerformed");
  const PriProv = usePatients([PatNum]).rows?.[0]?.PriProv || null;
  /** The reason is on file already: only the No is sent again. */
  const isRecorded = useRef(false);
  const code = notDocumentedIn(medical.history);
  const reasons = code?.Reasons ?? [];
  const form = useForm({
    stored: { fields: { reason: none, Note: "" }, etag: undefined },
    isNew: true,
    check: nothing,
    send: async ({ reason, Note }) => {
      if (!code) return null;
      if (!isRecorded.current) {
        const why = reasons[reason];
        const { CodeSystem, CodeValue } = code;
        const Body = {
          PatNum,
          ...(PriProv && { ProvNum: PriProv }),
          CodeSystem,
          CodeValue,
          ...(why && { CodeSystemReason: why.CodeSystem, CodeValueReason: why.CodeValue }),
          Note,
          DateEntry: today,
        };
        const saved = await record({ Body });
        if (!saved.ok) return saved;
        isRecorded.current = true;
      }
      return await info.save({ MedsDocumented: false });
    },
    readAgain: medical.readAgain,
    pick: () => undefined,
  });
  const { mine, set } = form;
  return (
    <Entry title={title} about={code?.Description} form={form}>
      <Fields>
        <ChoiceField
          label="Reason"
          isWide
          none={reasons.length > 0 ? "No reason" : "No reasons are imported"}
          value={mine.reason === none ? null : mine.reason}
          choices={reasons.map(({ Description }, value) => ({ value, text: Description }))}
          onChange={(reason) => set({ reason })}
        />
        <NoteField label="Note" rows={3} value={mine.Note} onChange={(Note) => set({ Note })} />
      </Fields>
    </Entry>
  );
}
