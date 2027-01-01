// SPDX-License-Identifier: AGPL-3.0-or-later
// The messages of a definition, the segments of the chosen one and the fields of the chosen segment (FormHL7DefMessageEdit.cs,
// FormHL7DefSegmentEdit.cs, FormHL7DefFieldEdit.cs). What is changed here is saved with the definition.
import { useState } from "react";
import type { BuiltInHl7 } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useSidePanel } from "../../../app/panel";
import type { Blocked } from "../../../ui/Button";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { PickField } from "../../../ui/PickField";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import {
  type FieldRow,
  fieldFault,
  inOrder,
  type MessageRow,
  messageFault,
  messageName,
  newAt,
  type SegmentRow,
  segmentFault,
  withRow,
} from "./rules";

const messageTypes = ["ACK", "ADT", "DFT", "ORU", "PPR", "SIU", "SRM", "SRR", "VXU"] as const;
const structures = ["ADT_A01", "DFT_P03", "ORU_R01", "PPR_PC1", "SIU_S12", "SRM_S01", "SRR_S01"] as const;
const segmentNames: readonly Schemas["SegmentNameHL7"][] = [
  ..."AIG AIL AIP AL1 ARQ DG1 EVN FT1 GT1 IN1 MSA MSH NK1 NTE OBR OBX ORC PID PD1 PR1 PRB PV1 RGS RXA RXR SCH SPM TQ1".split(
    " ",
  ),
  ..."Unknown ZEF ZPS ZX1".split(" "),
] as Schemas["SegmentNameHL7"][];
const dataTypes = (
  "CE CNE CP CQ CWE CX DR DT DTM EI EIP FT HD ID IS MSG NM PL PRL PT SI ST TQ Varied VID XAD XCN XON XPN XTN" as string
).split(" ") as Schemas["DataTypeHL7"][];
const choicesOf = <Value extends string>(values: readonly Value[]) => values.map((value) => ({ value, text: value }));

/** As it is typed: a number is text until it is taken. */
type Typed<Row, Number extends keyof Row> = Omit<Row, Number> & { order: string };
const numberIn = (text: string) => (/^\d{1,5}$/.test(text.trim()) ? Number(text) : Number.NaN);

interface Props {
  messages: readonly MessageRow[];
  onChange: (change: (now: readonly MessageRow[]) => readonly MessageRow[]) => void;
  known: BuiltInHl7["Fields"];
  /** Why messages and segments can't be changed: of a laboratory's they are fixed. */
  fixed: Blocked;
  /** Why fields can't be changed. */
  fieldsFixed: Blocked;
}

export function Tree({ messages, onChange, known, fixed, fieldsFixed }: Props) {
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const [chosen, setChosen] = useState<{ message: number | null; segment: number | null }>({
    message: null,
    segment: null,
  });
  const message = messages.find(({ at }) => at === chosen.message) ?? messages[0];
  const segment = message?.Segments.find(({ at }) => at === chosen.segment) ?? message?.Segments[0];
  const isFixed = Boolean(fixed.why || fixed.needs);
  const areFieldsFixed = Boolean(fieldsFixed.why || fieldsFixed.needs);

  const putSegments = (of: number, change: (now: readonly SegmentRow[]) => readonly SegmentRow[]) =>
    onChange((now) => now.map((one) => (one.at === of ? { ...one, Segments: change(one.Segments) } : one)));
  const putFields = (inMessage: number, of: number, change: (now: readonly FieldRow[]) => readonly FieldRow[]) =>
    putSegments(inMessage, (now) => now.map((one) => (one.at === of ? { ...one, Fields: change(one.Fields) } : one)));
  const surely = (what: string, more: string) =>
    ask({ title: `Delete ${what}?`, text: `${more} It is gone once the definition is saved.`, yes: "Delete" });

  const editMessage = (row: MessageRow) => {
    const { ItemOrder, ...rest } = row;
    const back = ({ order, ...typed }: Typed<MessageRow, "ItemOrder">): MessageRow => ({
      ...typed,
      ItemOrder: numberIn(order),
    });
    void open(
      <RecordPanel<Typed<MessageRow, "ItemOrder">>
        key={row.at}
        title="Message"
        about={row.MessageType === "NotDefined" ? "New" : messageName(row)}
        first={{ ...rest, order: String(ItemOrder) }}
        readOnly={isFixed}
        fields={() => [
          { kind: "choice", name: "MessageType", label: "Message Type", choices: choicesOf(messageTypes) },
          { kind: "choice", name: "MessageStructure", label: "Message Structure", choices: choicesOf(structures) },
          { kind: "choice", name: "InOrOut", label: "Direction", choices: choicesOf(["Incoming", "Outgoing"]) },
          { kind: "text", name: "order", label: "Order", isNumber: true, letters: 6, maxLength: 5 },
          { kind: "note", name: "Note", label: "Note" },
        ]}
        faultOf={(typed) =>
          messageFault(back(typed)) ??
          (Number.isNaN(numberIn(typed.order)) ? "The order must be a number from 0." : null)
        }
        onSave={async (typed) => {
          const next = back(typed);
          onChange((now) => inOrder(withRow(now, next), (one) => one.ItemOrder));
          setChosen({ message: next.at, segment: null });
          return null;
        }}
        onClose={close}
      />,
      { keepsPage: true },
    );
  };
  const editSegment = (of: number, row: SegmentRow) => {
    const { ItemOrder, ...rest } = row;
    const back = ({ order, ...typed }: Typed<SegmentRow, "ItemOrder">): SegmentRow => ({
      ...typed,
      ItemOrder: numberIn(order),
    });
    void open(
      <RecordPanel<Typed<SegmentRow, "ItemOrder">>
        key={row.at}
        title="Segment"
        about={row.SegmentName}
        first={{ ...rest, order: String(ItemOrder) }}
        readOnly={isFixed}
        fields={() => [
          { kind: "choice", name: "SegmentName", label: "Segment", choices: choicesOf(segmentNames) },
          { kind: "text", name: "order", label: "Order", isNumber: true, letters: 6, maxLength: 5 },
          { kind: "switch", name: "CanRepeat", label: "Can Repeat" },
          {
            kind: "switch",
            name: "IsOptional",
            label: "Is Optional",
            hint: "An incoming message without it is taken all the same.",
          },
          { kind: "note", name: "Note", label: "Note" },
        ]}
        faultOf={(typed) => segmentFault(back(typed))}
        onSave={async (typed) => {
          const next = back(typed);
          putSegments(of, (now) => inOrder(withRow(now, next), (one) => one.ItemOrder));
          setChosen({ message: of, segment: next.at });
          return null;
        }}
        onClose={close}
      />,
      { keepsPage: true },
    );
  };
  const editField = (inMessage: number, of: SegmentRow, row: FieldRow) => {
    const { OrdinalPos, ...rest } = row;
    const back = ({ order, ...typed }: Typed<FieldRow, "OrdinalPos">): FieldRow => ({
      ...typed,
      OrdinalPos: numberIn(order),
    });
    // One that the program doesn't know any more stays as it is.
    const names = row.FieldName && !known.some(({ Name }) => Name === row.FieldName) ? [row.FieldName] : [];
    const choices = [
      ...known.map(({ Name, DataType }) => ({ value: Name, text: Name, about: DataType })),
      ...choicesOf(names),
    ];
    void open(
      <RecordPanel<Typed<FieldRow, "OrdinalPos">>
        key={row.at}
        title="Field"
        about={`${of.SegmentName}${row.OrdinalPos ? `-${row.OrdinalPos}` : ""}`}
        first={{ ...rest, order: String(OrdinalPos) }}
        readOnly={areFieldsFixed}
        fields={(typed) => [
          {
            kind: "own",
            label: "Field Name",
            show: (draft, set) => (
              <PickField
                label="Field Name"
                hint="What the program puts there, or takes from there. Without one it is a fixed text."
                canBeNone
                none="None"
                readOnly={areFieldsFixed}
                choices={choices}
                value={draft.FieldName || null}
                onChange={(FieldName) => {
                  const about = known.find(({ Name }) => Name === FieldName);
                  set({
                    FieldName: FieldName ?? "",
                    ...(FieldName && { FixedText: "" }),
                    ...(about && { DataType: about.DataType, TableId: about.TableId }),
                  });
                }}
              />
            ),
          },
          { kind: "text", name: "FixedText", label: "Fixed Text", isOff: typed.FieldName !== "" },
          {
            kind: "choice",
            name: "DataType",
            label: "Data Type",
            // That of a field of the list is its own.
            readOnly: typed.FieldName !== "",
            choices: choicesOf(dataTypes),
          },
          { kind: "text", name: "order", label: "Position", isNumber: true, letters: 6, maxLength: 5 },
          { kind: "text", name: "TableId", label: "Table ID", letters: 10 },
        ]}
        faultOf={(typed) => {
          const next = back(typed);
          return fieldFault(next) ?? segmentFault({ ...of, Fields: withRow(of.Fields, next) });
        }}
        onSave={async (typed) => {
          const next = back(typed);
          putFields(inMessage, of.at, (now) => inOrder(withRow(now, next), (one) => one.OrdinalPos));
          return null;
        }}
        onClose={close}
      />,
      { keepsPage: true },
    );
  };
  const after = (orders: readonly number[]) => (orders.length > 0 ? Math.max(...orders) + 1 : 0);
  return (
    <>
      <Card
        title="Messages"
        level={2}
        actions={
          <Button
            icon="add"
            {...fixed}
            onPress={() =>
              editMessage({
                at: newAt(),
                HL7DefMessageNum: null,
                MessageType: "NotDefined",
                MessageStructure: "NotDefined",
                EventType: "NotDefined",
                InOrOut: "Incoming",
                ItemOrder: after(messages.map((one) => one.ItemOrder)),
                Note: "",
                Segments: [],
              })
            }
          >
            Add Message
          </Button>
        }
      >
        <EditList<MessageRow>
          label="Messages"
          rows={messages}
          rowKey={({ at }) => at}
          nameOf={messageName}
          now={message?.at}
          onOpen={({ at }) => setChosen({ message: at, segment: null })}
          columns={[
            { id: "name", head: "Message", kind: "show", show: messageName },
            {
              id: "segments",
              head: "Segments",
              kind: "show",
              isExtra: true,
              show: ({ Segments }) => Segments.map((one) => one.SegmentName).join(" "),
            },
            { id: "note", head: "Note", kind: "show", isExtra: "wide", show: ({ Note }) => Note },
          ]}
          menu={(row) => [
            { text: isFixed ? "Open" : "Edit", onSelect: () => editMessage(row) },
            {
              text: "Delete",
              isDanger: true,
              ...fixed,
              onSelect: () =>
                void surely(messageName(row), `With its ${row.Segments.length} segments.`).then(
                  (isSure) => isSure && onChange((now) => now.filter(({ at }) => at !== row.at)),
                ),
            },
          ]}
        />
        {messages.length === 0 && <p className={styles.quiet}>It has no message yet.</p>}
      </Card>
      {message && (
        <Card
          title={`Segments of ${messageName(message)}`}
          level={2}
          actions={
            <Button
              icon="add"
              {...fixed}
              onPress={() =>
                editSegment(message.at, {
                  at: newAt(),
                  HL7DefSegmentNum: null,
                  // The first of each message.
                  SegmentName: message.Segments.length === 0 ? "MSH" : "PID",
                  ItemOrder: after(message.Segments.map((one) => one.ItemOrder)),
                  CanRepeat: false,
                  IsOptional: false,
                  Note: "",
                  Fields: [],
                })
              }
            >
              Add Segment
            </Button>
          }
        >
          <EditList<SegmentRow>
            label="Segments"
            rows={message.Segments}
            rowKey={({ at }) => at}
            nameOf={({ SegmentName }) => SegmentName}
            now={segment?.at}
            onOpen={({ at }) => setChosen({ message: message.at, segment: at })}
            columns={[
              { id: "name", head: "Segment", kind: "show", show: ({ SegmentName }) => SegmentName },
              { id: "order", head: "Order", width: "5rem", kind: "show", show: ({ ItemOrder }) => ItemOrder },
              {
                id: "repeat",
                head: "Can Repeat",
                width: "7rem",
                kind: "show",
                show: ({ CanRepeat }) => (CanRepeat ? "Yes" : ""),
              },
              {
                id: "optional",
                head: "Is Optional",
                width: "7rem",
                kind: "show",
                show: ({ IsOptional }) => (IsOptional ? "Yes" : ""),
              },
              { id: "note", head: "Note", kind: "show", isExtra: true, show: ({ Note }) => Note },
            ]}
            menu={(row) => [
              { text: isFixed ? "Open" : "Edit", onSelect: () => editSegment(message.at, row) },
              {
                text: "Delete",
                isDanger: true,
                ...fixed,
                onSelect: () =>
                  void surely(`the segment ${row.SegmentName}`, `With its ${row.Fields.length} fields.`).then(
                    (isSure) => isSure && putSegments(message.at, (now) => now.filter(({ at }) => at !== row.at)),
                  ),
              },
            ]}
          />
        </Card>
      )}
      {message && segment && (
        <Card
          title={`Fields of ${segment.SegmentName}`}
          level={2}
          actions={
            <Button
              icon="add"
              {...fieldsFixed}
              onPress={() =>
                editField(message.at, segment, {
                  at: newAt(),
                  HL7DefFieldNum: null,
                  OrdinalPos: after(segment.Fields.map((one) => one.OrdinalPos)),
                  FieldName: "",
                  FixedText: "",
                  DataType: "ST",
                  TableId: "",
                })
              }
            >
              Add Field
            </Button>
          }
        >
          <EditList<FieldRow>
            label="Fields"
            rows={segment.Fields}
            rowKey={({ at }) => at}
            nameOf={({ FieldName, FixedText }) => FieldName || FixedText}
            onOpen={(row) => editField(message.at, segment, row)}
            columns={[
              {
                id: "name",
                head: "Field Name or Fixed Text",
                kind: "show",
                show: ({ FieldName, FixedText }) => FieldName || `“${FixedText}”`,
              },
              { id: "position", head: "Position", width: "6rem", kind: "show", show: ({ OrdinalPos }) => OrdinalPos },
              { id: "type", head: "Type", width: "5rem", kind: "show", show: ({ DataType }) => DataType },
              { id: "table", head: "Table ID", kind: "show", isExtra: true, show: ({ TableId }) => TableId },
            ]}
            menu={(row) => [
              {
                text: areFieldsFixed ? "Open" : "Edit",
                onSelect: () => editField(message.at, segment, row),
              },
              {
                text: "Delete",
                isDanger: true,
                ...fieldsFixed,
                onSelect: () =>
                  void surely(`the field ${row.FieldName || row.FixedText}`, "").then(
                    (isSure) =>
                      isSure && putFields(message.at, segment.at, (now) => now.filter(({ at }) => at !== row.at)),
                  ),
              },
            ]}
          />
          {segment.Fields.length === 0 && <p className={styles.quiet}>It has no field yet.</p>}
        </Card>
      )}
    </>
  );
}
