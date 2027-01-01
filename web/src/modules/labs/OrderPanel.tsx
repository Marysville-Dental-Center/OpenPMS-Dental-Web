// SPDX-License-Identifier: AGPL-3.0-or-later
// Lab Order Edit: a new order, or one that is there, with its results. What only a message between computers needs is folded below.
import { type ReactNode, useState } from "react";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading, Nothing } from "../../ui/States";
import { orderStatuses, specimenActions } from "./codes.data";
import { FindCode, Group, Hl7TimeField } from "./fields";
import { orderFields, placerNumber } from "./fields.data";
import styles from "./Labs.module.css";
import { ResultPanel } from "./ResultPanel";
import { ResultTable } from "./ResultTable";
import {
  commentsIn,
  type Order,
  type OrderWhole,
  orderNumberOf,
  orderResults,
  type Result,
  timeShown,
  withoutSigns,
} from "./results";
import { useRules } from "./rules";
import { type Edits, type ResultEdit, useOrder } from "./useOrder";

/** The registry's number for the National Provider Identifier. */
const npiRoot = "2.16.840.1.113883.4.6";
/** Their words are whole sentences. The first is for none. */
const choicesOf = (names: Readonly<Record<string, string>>) => [
  { value: "", text: "" },
  ...Object.entries(names).map(([value, text]) => ({ value, text })),
];
const empty: ResultEdit = { changes: {}, notes: [] };

interface Line {
  /** Its number, or the place among the new ones. */
  at: { number: number } | { index: number };
  stored: Result | undefined;
  edit: ResultEdit;
}
function linesOf(stored: OrderWhole | undefined, { results, added, deleted }: Edits): readonly Line[] {
  return [
    ...(stored?.Results ?? []).flatMap((one): Line[] => {
      const number = one.EhrLabResultNum ?? 0;
      return deleted.has(number) ? [] : [{ at: { number }, stored: one, edit: results.get(number) ?? empty }];
    }),
    ...added.map((edit, index): Line => ({ at: { index }, stored: undefined, edit })),
  ];
}
const mineOf = ({ stored, edit }: Line): Partial<Result> => ({ ...stored, ...edit.changes });

export function OrderPanel({
  PatNum,
  EhrLabNum,
  isParent = false,
  onBack,
  onClose,
}: {
  PatNum: number;
  /** `null`: a new one. */
  EhrLabNum: number | null;
  /** The order from which another one came, only to read. */
  isParent?: boolean;
  onBack?: () => void;
  onClose: () => void;
}) {
  const one = useOrder(PatNum, EhrLabNum);
  const { stored, edits, answer } = one;
  const ask = useAsk();
  const tell = useTell();
  const mayGoOn = useRules(PatNum);
  const { lists } = useLists("Providers");
  const roots = useApi("listOIDInternals", { Query: { Limit: 100 } }, { old: { types: ["oidinternal.*"] } });
  const [isAuto, setAuto] = useState(EhrLabNum === null);
  const [note, setNote] = useState("");
  const [faults, setFaults] = useState<Record<string, string | null>>({});
  const [trouble, setTrouble] = useState("");
  const [showsAll, setAll] = useState(false);
  const [instead, setInstead] = useState<ReactNode>(null);
  const isUnsaved = one.isUnsaved || note !== "";
  useUnsaved(isUnsaved);

  const title = isParent ? "Parent Lab Order" : EhrLabNum === null ? "New Lab Order" : "Lab Order";
  if ((EhrLabNum !== null && !stored) || !lists) {
    const problem = answer.error ? troubleOf(answer.error) : null;
    const isGone = (answer.error as { status?: number } | null)?.status === 404;
    return (
      <Panel title={title} onClose={onClose}>
        {problem ? (
          <Failed
            title={isGone ? "This lab order no longer exists." : problem.title}
            request={problem.request}
            onRetry={() => void answer.refetch()}
          />
        ) : (
          <Loading>Reading the lab order</Loading>
        )}
      </Panel>
    );
  }
  if (instead) return instead;

  const readOnly = isParent;
  const mine: Partial<Order> = { ...stored, ...edits.order };
  const change = (next: Partial<Order>) => one.change({ order: { ...edits.order, ...next } });
  const lines = linesOf(stored, edits);

  const put = ({ at }: Line, edit: ResultEdit) => {
    if ("number" in at) one.change({ results: new Map(edits.results).set(at.number, edit) });
    else one.change({ added: edits.added.with(at.index, edit) });
  };
  const drop = ({ at }: Line) => {
    if ("number" in at) one.change({ deleted: new Set(edits.deleted).add(at.number) });
    else one.change({ added: edits.added.filter((_, index) => index !== at.index) });
  };
  const openResult = (line: Line | null) => {
    const back = () => setInstead(null);
    setInstead(
      <ResultPanel
        stored={line?.stored}
        edit={line?.edit ?? empty}
        readOnly={readOnly}
        onTake={(edit) => {
          if (line) put(line, edit);
          else one.change({ added: [...edits.added, edit] });
          back();
        }}
        onDelete={() => {
          if (line) drop(line);
          back();
        }}
        onBack={back}
        onClose={onClose}
      />,
    );
  };

  const provider = lists.Providers.find(
    (him) =>
      mine.OrderingProviderID &&
      (mine.OrderingProviderIdentifierTypeCode === "PRN"
        ? String(him.ProvNum) === mine.OrderingProviderID
        : him.NationalProvID === mine.OrderingProviderID),
  );
  const setProvider = (ProvNum: number | null) => {
    const him = lists.Providers.find((each) => each.ProvNum === ProvNum);
    if (!him) return;
    const root = roots.data?.data.Items.find((each) => each.IDType === "Provider")?.IDRoot ?? "";
    const isNpi = Boolean(him.NationalProvID);
    change({
      OrderingProviderID: isNpi ? him.NationalProvID : String(him.ProvNum),
      OrderingProviderIdentifierTypeCode: isNpi ? "NPI" : "PRN",
      OrderingProviderAssigningAuthorityNamespaceID: "",
      OrderingProviderAssigningAuthorityUniversalID: isNpi ? npiRoot : root,
      OrderingProviderAssigningAuthorityIDType: "ISO",
      OrderingProviderNameTypeCode: "L",
      OrderingProviderFName: him.FName,
      OrderingProviderLName: him.LName,
      OrderingProviderMiddleNames: him.MI,
    });
  };

  const save = async (): Promise<void> => {
    setTrouble("");
    if (Object.values(faults).some(Boolean)) return setTrouble("Please fix data entry errors first.");
    const hasNumber =
      (mine.PlacerOrderNum && mine.PlacerOrderUniversalID) || (mine.FillerOrderNum && mine.FillerOrderUniversalID);
    if (!isAuto && !hasNumber) {
      setAll(true);
      return setTrouble("Order must have valid placer or filler order number with universal ID.");
    }
    if (note) return setTrouble("The note isn't added yet. Choose Add Note, or empty it.");
    const entered = lines.filter((line) => !line.stored || Object.keys(line.edit.changes).length > 0).map(mineOf);
    if (!(await mayGoOn(entered))) return;
    const fault = await one.save(isAuto);
    if (fault) return setTrouble(fault);
    tell({ kind: "done", text: "The lab order is saved." });
    onClose();
  };
  const remove = async () => {
    const isYes = await ask({
      title: "Delete this lab order?",
      text: "This will delete the entire lab order and all attached lab results. This cannot be undone.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    const fault = await one.remove();
    if (fault) return setTrouble(fault);
    tell({ kind: "done", text: "The lab order is deleted." });
    onClose();
  };
  const addNote = () => {
    const comment = withoutSigns(note).trim();
    if (comment) one.change({ notes: [...edits.notes, comment] });
    setNote("");
  };

  const time = (
    field:
      | "ObservationDateTimeStart"
      | "ObservationDateTimeEnd"
      | "ResultDateTime"
      | "TQ1DateTimeStart"
      | "TQ1DateTimeEnd",
    label: string,
  ) => (
    <Hl7TimeField
      label={label}
      value={mine[field] ?? ""}
      readOnly={readOnly}
      onChange={(value) => change({ [field]: value })}
      onFault={(fault) => setFaults((before) => ({ ...before, [field]: fault }))}
    />
  );
  const specimens = (stored?.Specimens ?? []).map((each) => {
    const reasons = (each.RejectReasons ?? []).map(
      (why) => why.SpecimenRejectReasonText || why.SpecimenRejectReasonTextAlt || why.SpecimenRejectReasonTextOriginal,
    );
    const conditions = (each.Conditions ?? []).map(
      (how) => how.SpecimenConditionText || how.SpecimenConditionTextAlt || how.SpecimenConditionTextOriginal,
    );
    return [
      each.SpecimenTypeText || each.SpecimenTypeTextAlt || "Specimen",
      each.CollectionDateTimeStart && `collected ${timeShown(each.CollectionDateTimeStart)}`,
      ...conditions,
      reasons.length > 0 && `Rejected: ${reasons.filter(Boolean).join(", ") || "no reason given"}`,
    ]
      .filter(Boolean)
      .join(", ");
  });
  const copies = (stored?.CopyTos ?? []).map((him) =>
    [him.CopyToPrefix, him.CopyToFName, him.CopyToLName, him.CopyToSuffix].filter(Boolean).join(" "),
  );
  const info = (stored?.ClinicalInfos ?? []).map((each) => each.ClinicalInfoText || each.ClinicalInfoTextAlt || "");
  const parent = mine.ParentPlacerOrderNum || mine.ParentFillerOrderNum || "";
  const notes = [...commentsIn(stored?.Notes), ...edits.notes];
  return (
    <Panel
      title={title}
      about={stored && orderNumberOf(stored) ? `Order ${orderNumberOf(stored)}` : undefined}
      isWide
      isUnsaved={isUnsaved}
      isSaving={one.isSaving}
      message={
        (trouble || one.isOld) && (
          <>
            {trouble && <Bar kind="danger">{trouble}</Bar>}
            {one.isOld && !trouble && (
              <Bar kind="warning">
                Someone else has changed this order meanwhile. What you typed stands here over theirs.
              </Bar>
            )}
          </>
        )
      }
      buttons={
        onBack ? (
          <Button onPress={onBack}>Back</Button>
        ) : (
          stored && (
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                {
                  text: "View Parent",
                  ...(!parent && { why: "This order has no parent." }),
                  onSelect: () =>
                    setInstead(
                      <Parent PatNum={PatNum} order={stored} onBack={() => setInstead(null)} onClose={onClose} />,
                    ),
                },
                { text: "Delete", icon: "delete", isDanger: true, onSelect: () => void remove() },
              ]}
            >
              More for this order
            </MenuButton>
          )
        )
      }
      {...(!readOnly && {
        onSave: async () => {
          await save();
          return false;
        },
      })}
      onClose={onClose}
    >
      <div className={styles.stack}>
        <Fields>
          <TextField
            label="Test Performed"
            isWide
            maxLength={255}
            value={mine.UsiText ?? ""}
            readOnly={readOnly}
            onChange={(UsiText) => change({ UsiText })}
          />
          {!readOnly && (
            <FindCode
              label="Find the Test"
              system="LOINC"
              text={mine.UsiID ?? ""}
              readOnly={readOnly}
              onFind={({ code, text, original }) =>
                change({ UsiID: code, UsiCodeSystemName: "LN", UsiText: text, UsiTextOriginal: original })
              }
            />
          )}
          <PickField
            label="Ordering Provider"
            value={provider?.ProvNum ?? null}
            none={[mine.OrderingProviderLName, mine.OrderingProviderFName].filter(Boolean).join(", ")}
            choices={lists.Providers.map((him) => ({
              value: him.ProvNum,
              short: him.Abbr,
              text: [him.FName, him.LName].filter(Boolean).join(" ") || him.Abbr,
              isHidden: him.IsHidden,
            }))}
            readOnly={readOnly}
            onChange={setProvider}
          />
          <ChoiceField
            label="Results Status"
            isWide
            value={mine.ResultStatus ?? ""}
            choices={choicesOf(orderStatuses)}
            readOnly={readOnly}
            onChange={(value) => change({ ResultStatus: (value || null) as NonNullable<Order["ResultStatus"]> | null })}
          />
          <ChoiceField
            label="Specimen Action"
            isWide
            value={mine.SpecimenActionCode ?? ""}
            choices={choicesOf(specimenActions)}
            readOnly={readOnly}
            onChange={(value) =>
              change({ SpecimenActionCode: (value || null) as NonNullable<Order["SpecimenActionCode"]> | null })
            }
          />
          {time("ObservationDateTimeStart", "Collected")}
          {time("ObservationDateTimeEnd", "Collected until")}
          {time("ResultDateTime", "Last Update")}
        </Fields>
        <div className={styles.checks}>
          <CheckField
            label="Notify provider when ready"
            checked={mine.ListEhrLabResultsHandlingN ?? false}
            readOnly={readOnly}
            onChange={(next) => change({ ListEhrLabResultsHandlingN: next })}
          />
          <CheckField
            label="Film results with patient"
            checked={mine.ListEhrLabResultsHandlingF ?? false}
            readOnly={readOnly}
            onChange={(next) => change({ ListEhrLabResultsHandlingF: next })}
          />
          {EhrLabNum === null && (
            <CheckField label="Give it the next order number" checked={isAuto} onChange={setAuto} />
          )}
        </div>
        {!isAuto && EhrLabNum === null && (
          <Group group={placerNumber} value={mine} readOnly={readOnly} onChange={change} />
        )}
        <Section
          title="Results"
          actions={
            !readOnly && (
              <Button kind="subtle" icon="add" onPress={() => openResult(null)}>
                Add Result
              </Button>
            )
          }
        >
          {lines.length > 0 ? (
            <ResultTable
              label="Results of this order"
              rows={orderResults(
                lines.map((line) => ({
                  ...mineOf(line),
                  Notes: [...(line.stored?.Notes ?? []), ...line.edit.notes.map((Comments) => ({ Comments }))],
                })),
              )}
              onOpen={(_, index) => openResult(lines[index] ?? null)}
            />
          ) : (
            <Nothing>No results yet.</Nothing>
          )}
        </Section>
        <Section title="Notes">
          {notes.map((text) => (
            <p key={text} className={styles.text}>
              {text}
            </p>
          ))}
          {!readOnly && (
            <>
              <NoteField
                label="Note"
                rows={2}
                value={note}
                fault={
                  withoutSigns(note) !== note
                    ? "The characters |, ^, ~, \\, &, and # can't be in a comment. They are left out."
                    : null
                }
                onChange={setNote}
              />
              <Button
                kind="subtle"
                icon="add"
                {...(!note.trim() && { why: "Nothing is typed yet." })}
                onPress={addNote}
              >
                Add Note
              </Button>
            </>
          )}
        </Section>
        {stored && (
          <Facts
            facts={[
              { name: "Specimens", value: specimens.join("; ") },
              { name: "Results Copy To", value: copies.filter(Boolean).join(", ") },
              { name: "Clinical Information", value: info.filter(Boolean).join(", ") },
              { name: "Parent Result", value: parent },
            ]}
          />
        )}
        <Button kind="subtle" pressed={showsAll} onPress={() => setAll(!showsAll)}>
          {showsAll ? "Hide Numbers and Codes" : "Show Numbers and Codes"}
        </Button>
        {showsAll && (
          <>
            {EhrLabNum !== null && <Group group={placerNumber} value={mine} readOnly={readOnly} onChange={change} />}
            {orderFields.map((group) => (
              <Group key={group.title} group={group} value={mine} readOnly={readOnly} onChange={change} />
            ))}
            <Section title="TQ1">
              <Fields>
                {time("TQ1DateTimeStart", "Start")}
                {time("TQ1DateTimeEnd", "Stop")}
              </Fields>
            </Section>
          </>
        )}
      </div>
    </Panel>
  );
}

/** The order that this one came from, by its numbers. */
function Parent({
  PatNum,
  order,
  onBack,
  onClose,
}: {
  PatNum: number;
  order: Order;
  onBack: () => void;
  onClose: () => void;
}) {
  const find = (OrderNumber: string | undefined, OrderUniversalID: string | undefined) => ({
    inputs: { Query: { OrderNumber: OrderNumber ?? "", ...(OrderUniversalID && { OrderUniversalID }) } },
    isOn: Boolean(OrderNumber),
  });
  const placer = find(order.ParentPlacerOrderNum, order.ParentPlacerOrderUniversalID);
  const filler = find(order.ParentFillerOrderNum, order.ParentFillerOrderUniversalID);
  const old = { types: ["ehrlab.*"] };
  const byPlacer = useApi("listEhrLabs", placer.inputs, { isOn: placer.isOn, old });
  const byFiller = useApi("listEhrLabs", filler.inputs, { isOn: filler.isOn, old });
  const found = byPlacer.data?.data.Items[0] ?? byFiller.data?.data.Items[0];
  if (found?.EhrLabNum)
    return (
      <OrderPanel
        PatNum={found.PatNum ?? PatNum}
        EhrLabNum={found.EhrLabNum}
        isParent
        onBack={onBack}
        onClose={onClose}
      />
    );
  const isReading = (placer.isOn && byPlacer.isPending) || (filler.isOn && byFiller.isPending);
  return (
    <Panel title="Parent Lab Order" buttons={<Button onPress={onBack}>Back</Button>} onClose={onClose}>
      {isReading ? <Loading /> : <Nothing>The parent of this order isn't stored here.</Nothing>}
    </Panel>
  );
}
