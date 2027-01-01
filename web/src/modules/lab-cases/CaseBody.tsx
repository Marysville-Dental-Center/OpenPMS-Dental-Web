// SPDX-License-Identifier: AGPL-3.0-or-later
// What a lab case consists of: its four steps and when it is due, the order, the products, the visit, the invoice, and what was sent online.
// On the page each is a card, in the panel a section.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ask } from "../../api/client";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { wordsFor } from "../../app/form";
import { Button } from "../../ui/Button";
import { Card, Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { type Day, shortDate, useToday } from "../../ui/dates";
import { ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { Icon, type IconName } from "../../ui/Icon";
import { MenuButton } from "../../ui/Menu";
import { MoneyField } from "../../ui/MoneyField";
import { Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { TimeField } from "../../ui/TimeField";
import {
  dueWords,
  momentOf,
  momentText,
  type Online,
  type Product,
  type StepField,
  steps,
  type Visit,
  visitText,
} from "./cases";
import styles from "./LabCase.module.css";
import { type Case, useTurnarounds } from "./useCase";
import { useVisitTeeth } from "./visitTeeth";

function Part({
  title,
  icon,
  isPanel,
  actions,
  children,
}: {
  title: string;
  icon: IconName;
  isPanel: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (isPanel)
    return (
      <Section title={title} actions={actions}>
        {children}
      </Section>
    );
  return (
    <Card title={title} icon={icon} actions={actions}>
      {children}
    </Card>
  );
}

// ---- Times ---------------------------------------------------------------------------------------------------------------------------

/** Day and time of one moment. A day alone is its midnight, as the old window had it. */
function MomentFields({
  label,
  value,
  fault,
  onChange,
}: {
  label: string;
  value: string | null;
  fault: string | null | undefined;
  onChange: (value: string | null, fault: string | null) => void;
}) {
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const { minutes: now } = useNow();
  const at = momentOf(value, inPractice);
  const faults = useRef<{ day: string | null; time: string | null }>({ day: null, time: null });
  const take = (day: Day | null, minutes: number | null) =>
    onChange(day && timeAt(day, minutes ?? 0), faults.current.day ?? faults.current.time);
  return (
    <div className={styles.moment}>
      <DateField
        label={`Date ${label}`}
        value={at?.day ?? null}
        fault={fault}
        onChange={(day, wrong) => {
          faults.current.day = wrong;
          take(day, at?.minutes ?? null);
        }}
      />
      <TimeField
        label={`Time ${label}`}
        now={now}
        readOnly={!at}
        value={at?.minutes ?? null}
        onChange={(minutes, wrong) => {
          faults.current.time = wrong;
          take(at?.day ?? null, minutes);
        }}
      />
    </div>
  );
}

function Tracking({ one, isPanel }: { one: Case; isPanel: boolean }) {
  const { form, why, window } = one;
  const { mine, faults, set, take } = form;
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const now = useNow();
  const [editing, setEditing] = useState<StepField | null>(null);
  const [trouble, setTrouble] = useState("");
  const turnarounds = useTurnarounds(mine.LaboratoryNum);
  const at = (time: string | null | undefined) => momentOf(time, inPractice);
  const step = steps.find(({ field }) => field === editing);
  const visit =
    mine.AptNum && window?.Appointment?.AptStatus !== "UnschedList" ? at(window?.Appointment?.AptDateTime) : null;
  const words = dueWords({
    due: at(mine.DateTimeDue),
    received: at(mine.DateTimeRecd ?? mine.DateTimeChecked),
    visit,
    now,
  });
  const setDue = async (LabTurnaroundNum: number) => {
    setTrouble("");
    try {
      const { data } = await ask("getLabTurnaroundDueDate", {
        Path: { LabTurnaroundNum },
        Query: { DateSent: now.day },
      });
      set({ DateTimeDue: data.DateTimeDue });
    } catch (error) {
      setTrouble(wordsFor(error));
    }
  };
  return (
    <Part title="Tracking" icon="clock" isPanel={isPanel}>
      <ol className={styles.steps}>
        {steps.map(({ field, name }) => {
          const time = at(mine[field]);
          return (
            <li key={field} data-done={time ? "" : undefined}>
              <span className={styles.sign}>{time && <Icon name="check" />}</span>
              <strong>{name}</strong>
              {time ? (
                <button
                  type="button"
                  className={styles.time}
                  aria-expanded={editing === field}
                  disabled={why !== undefined}
                  onClick={() => setEditing(editing === field ? null : field)}
                >
                  {momentText(time)}
                </button>
              ) : (
                <Button
                  {...(why && { why: "It can't be changed." })}
                  onPress={() => set({ [field]: timeAt(now.day, now.minutes) })}
                >
                  Now<span className="only-read">{` for ${name}`}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {step && (
        <div className={styles.edit}>
          <MomentFields
            key={step.field}
            label={step.name.replace("Quality ", "")}
            value={mine[step.field]}
            fault={faults[step.field]}
            onChange={take(step.field)}
          />
          <Button
            onPress={() => {
              take(step.field)(null, null);
              setEditing(null);
            }}
          >
            Not yet
          </Button>
          <Button kind="subtle" onPress={() => setEditing(null)}>
            Done
          </Button>
        </div>
      )}
      <div className={styles.due}>
        {why ? (
          <p>{`Due ${momentText(at(mine.DateTimeDue)) || "on no day"}`}</p>
        ) : (
          <>
            <MomentFields
              label="Due"
              value={mine.DateTimeDue}
              fault={faults.DateTimeDue}
              onChange={take("DateTimeDue")}
            />
            {turnarounds.length > 0 && (
              <ChoiceField
                label="Set Due Date"
                value={null}
                none="By turnaround"
                choices={turnarounds.map(({ LabTurnaroundNum = 0, Description, DaysActual }) => ({
                  value: LabTurnaroundNum,
                  text: `${Description}, ${DaysActual}`,
                }))}
                onChange={(number) => void setDue(number)}
              />
            )}
          </>
        )}
        {words && <p className={styles.quiet}>{words}</p>}
        {trouble && <p role="alert">{trouble}</p>}
      </div>
    </Part>
  );
}

// ---- The order -----------------------------------------------------------------------------------------------------------------------

function Order({
  one,
  isPanel,
  onAutoNote,
  dictate,
}: Pick<CaseBodyProps, "one" | "isPanel" | "onAutoNote" | "dictate">) {
  const { form, why, laboratories, providers } = one;
  const { mine, faults, set } = form;
  const isLocked = why !== undefined;
  const box = useRef<HTMLDivElement>(null);
  return (
    <Part title="Order" icon="edit" isPanel={isPanel}>
      <Fields>
        <PickField
          label="Lab"
          isWide={isPanel}
          required
          readOnly={isLocked}
          value={mine.LaboratoryNum}
          none={mine.LaboratoryNum ? "Lab Not Found" : "None chosen"}
          fault={faults.LaboratoryNum}
          choices={laboratories.map(({ LaboratoryNum = 0, Description = "", Phone, IsHidden }) => ({
            value: LaboratoryNum,
            text: [Description, Phone].filter(Boolean).join(" · "),
            isHidden: IsHidden,
          }))}
          onChange={(LaboratoryNum) => set({ LaboratoryNum })}
        />
        <PickField
          label="Provider"
          isWide={isPanel}
          required
          readOnly={isLocked}
          value={mine.ProvNum}
          none="None chosen"
          fault={faults.ProvNum}
          choices={providers.map(({ ProvNum, Abbr, FName, LName, IsHidden }) => ({
            value: ProvNum,
            short: Abbr,
            text: [FName, LName].filter(Boolean).join(" ") || Abbr,
            isHidden: IsHidden,
          }))}
          onChange={(ProvNum) => set({ ProvNum })}
        />
      </Fields>
      <div ref={box}>
        <NoteField
          kind="Lab"
          label="Instructions"
          rows={4}
          readOnly={isLocked}
          value={mine.Instructions}
          onChange={(Instructions) => set({ Instructions })}
        />
      </div>
      {!isLocked && (
        <div className={styles.words}>
          <Button
            icon="edit"
            kind="subtle"
            onPress={() =>
              onAutoNote(box.current?.querySelector("textarea")?.selectionStart ?? mine.Instructions.length)
            }
          >
            Auto Note
          </Button>
          {dictate}
        </div>
      )}
    </Part>
  );
}

// ---- Products ------------------------------------------------------------------------------------------------------------------------

const emptyProduct: Product = { Material: "", Shade: "", ToothRange: "", Notes: "" };
function Products({ one, isPanel }: { one: Case; isPanel: boolean }) {
  const { form, why } = one;
  const { mine, set } = form;
  /** Which one is open; the place behind the last is a new one. */
  const [at, setAt] = useState<number | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at !== null) heading.current?.querySelector("input")?.focus();
  }, [at]);
  const put = (next: Product | null) => {
    const all = [...mine.Products];
    if (next) all[at ?? all.length] = next;
    else if (at !== null) all.splice(at, 1);
    set({ Products: all });
    setAt(null);
  };
  return (
    <Part
      title="Products"
      icon="tasks"
      isPanel={isPanel}
      actions={
        !why && (
          <Button icon="add" onPress={() => setAt(mine.Products.length)}>
            Add<span className="only-read"> product</span>
          </Button>
        )
      }
    >
      {mine.Products.length > 0 && (
        <div className={styles.scroller}>
          <table className={styles.table} aria-label="Products">
            <thead>
              <tr>
                {["Material", "Shade", "Teeth", "Notes"].map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
                <th scope="col">
                  <span className="only-read">What can be done</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {mine.Products.map((product, index) => (
                <tr key={product.LabCaseProductNum ?? `new ${index}`}>
                  <td>{product.Material}</td>
                  <td>{product.Shade}</td>
                  <td>{product.ToothRange}</td>
                  <td>{product.Notes}</td>
                  <td>
                    {!why && (
                      <MenuButton
                        kind="subtle"
                        icon="more"
                        iconOnly
                        iconAfter={undefined}
                        entries={[
                          { text: "Edit", icon: "edit", onSelect: () => setAt(index) },
                          {
                            text: "Delete",
                            icon: "delete",
                            isDanger: true,
                            onSelect: () => {
                              set({ Products: mine.Products.filter((_, other) => other !== index) });
                              setAt(null);
                            },
                          },
                        ]}
                      >
                        {`More for ${product.Material || "this product"}`}
                      </MenuButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mine.Products.length === 0 && at === null && <p className={styles.quiet}>No products are entered.</p>}
      {at !== null && (
        <div ref={heading}>
          <ProductForm
            key={at}
            first={mine.Products[at] ?? emptyProduct}
            isNew={at >= mine.Products.length}
            visit={mine}
            onCancel={() => setAt(null)}
            onDone={put}
          />
        </div>
      )}
    </Part>
  );
}

function ProductForm({
  first,
  isNew,
  visit,
  onDone,
  onCancel,
}: {
  first: Product;
  isNew: boolean;
  visit: { AptNum: number | null; PlannedAptNum: number | null };
  onDone: (product: Product) => void;
  onCancel: () => void;
}) {
  const [mine, setMine] = useState(first);
  const [fault, setFault] = useState("");
  const { teeth, error, retry } = useVisitTeeth(visit, true);
  // A new one begins with the teeth of its visit, unless somebody has typed some meanwhile.
  const isFilled = useRef(!isNew);
  useEffect(() => {
    if (isFilled.current || teeth === undefined) return;
    isFilled.current = true;
    setMine((now) => (now.ToothRange ? now : { ...now, ToothRange: teeth }));
  }, [teeth]);
  const fromProcedures = () => {
    if (error) {
      retry();
      setFault(`The procedures of the visit couldn't be read. ${wordsFor(error)}`);
    } else if (!teeth) setFault("The lab case's appointment has no procedures with teeth.");
    else {
      setFault("");
      setMine({ ...mine, ToothRange: teeth });
    }
  };
  const field = (name: "Material" | "Shade" | "ToothRange" | "Notes", label: string) => (
    <TextField
      label={label}
      maxLength={name === "Notes" ? 65_535 : 255}
      value={mine[name] ?? ""}
      onChange={(text) => setMine({ ...mine, [name]: text })}
    />
  );
  const done = () => {
    const names = ["Material", "Shade", "ToothRange", "Notes"] as const;
    const next = { ...mine, ...Object.fromEntries(names.map((name) => [name, mine[name]?.trim() ?? ""])) };
    if (names.every((name) => !next[name])) setFault("Enter the material, shade, teeth or notes of the product.");
    else onDone(next);
  };
  return (
    <div className={styles.product}>
      <Fields>
        {field("Material", "Material")}
        {field("Shade", "Shade")}
        {field("ToothRange", "Teeth")}
        {field("Notes", "Notes")}
      </Fields>
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.line}>
        <Button onPress={done}>Take over</Button>
        <Button
          kind="subtle"
          {...(teeth === undefined && !error && { why: "The procedures are being read." })}
          onPress={fromProcedures}
        >
          From Procedures
        </Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ---- The visit -----------------------------------------------------------------------------------------------------------------------

function VisitLine({
  name,
  visit,
  isAttached,
  why,
  onDetach,
  onOpen,
}: {
  name: string;
  visit: Visit | null | undefined;
  isAttached: boolean;
  why: string | undefined;
  onDetach: () => void;
  onOpen: ((AptNum: number) => void) | undefined;
}) {
  const today = useToday();
  const inPractice = useInPractice();
  const isPlanned = visit?.AptStatus === "Planned";
  const text = visit
    ? isPlanned
      ? visit.ProcDescript || "Attached"
      : visitText(visit, today, inPractice)
    : "Attached";
  return (
    <div className={styles.visit}>
      <div>
        <span className={styles.quiet}>{name}</span>
        {!isAttached ? (
          <span>None</span>
        ) : visit && onOpen ? (
          <button type="button" className={styles.link} onClick={() => onOpen(visit.AptNum)}>
            {text}
          </button>
        ) : (
          <strong>{text}</strong>
        )}
        {isAttached && visit && !isPlanned && <span className={styles.quiet}>{visit.ProcDescript}</span>}
      </div>
      {isAttached && !why && (
        <Button onPress={onDetach}>
          Detach<span className="only-read">{` ${name}`}</span>
        </Button>
      )}
    </div>
  );
}

function Visits({
  one,
  isPanel,
  onOpenVisit,
}: {
  one: Case;
  isPanel: boolean;
  onOpenVisit: ((AptNum: number) => void) | undefined;
}) {
  const { form, why, window } = one;
  const { mine, set } = form;
  return (
    <Part title="Visit" icon="appointments" isPanel={isPanel}>
      <VisitLine
        name="Appointment"
        visit={window?.Appointment}
        isAttached={mine.AptNum !== null}
        why={why}
        onDetach={() => set({ AptNum: null })}
        onOpen={onOpenVisit}
      />
      <VisitLine
        name="Planned Appt"
        visit={window?.PlannedAppointment}
        isAttached={mine.PlannedAptNum !== null}
        why={why}
        onDetach={() => set({ PlannedAptNum: null })}
        onOpen={onOpenVisit}
      />
      {mine.AptNum === null && mine.PlannedAptNum === null && (
        <p className={styles.quiet}>It is attached from the appointment.</p>
      )}
    </Part>
  );
}

// ---- Invoice, and what was sent online -----------------------------------------------------------------------------------------------

function Invoice({ one, isPanel }: { one: Case; isPanel: boolean }) {
  const { form, why } = one;
  const { mine, faults, set, take } = form;
  const isLocked = why !== undefined;
  return (
    <Part title="Invoice" icon="account" isPanel={isPanel}>
      <Fields>
        <MoneyField
          label="Fee"
          readOnly={isLocked}
          value={mine.LabFee}
          fault={faults.LabFee}
          onChange={take("LabFee")}
        />
        <TextField
          label="Invoice Number"
          maxLength={255}
          readOnly={isLocked}
          value={mine.InvoiceNum}
          onChange={(InvoiceNum) => set({ InvoiceNum })}
        />
      </Fields>
    </Part>
  );
}

const orderWords: Record<string, string> = {
  InProgress: "In Progress",
  OnHold: "On Hold",
  CreditPending: "Credit Pending",
};
export const scannerNames = { ITero: "iTero", Medit: "Medit" } as const;
function SentOnline({ online, isPanel }: { online: Online; isPanel: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const { Sent, Accounts } = online;
  if (!Sent) return null;
  const status = Sent.OrderStatus ? (orderWords[Sent.OrderStatus] ?? Sent.OrderStatus) : "The status isn't known";
  const account = Accounts.find((each) => each.GlidewellAcctNum === Sent.GlidewellAcctNum)?.AccountNumber;
  return (
    <Part
      title="Sent online"
      icon="open"
      isPanel={isPanel}
      actions={<Button onPress={() => setOpen(!isOpen)}>{isOpen ? "Less" : "Details"}</Button>}
    >
      <div>
        <strong>{status}</strong>
        <p className={styles.quiet}>{`Glidewell${account ? `, account ${account}` : ""}`}</p>
      </div>
      {Sent.OrderStatus === "Initialized" && (
        <p>{`Take the scan on the ${scannerNames[Sent.Scanner]} scanner and pick this case there.`}</p>
      )}
      {Sent.OutboundTrackingNumber && !isOpen && (
        <p className={styles.quiet}>{[Sent.OutboundCarrier, Sent.OutboundTrackingNumber].filter(Boolean).join(" ")}</p>
      )}
      {isOpen && (
        <Facts
          facts={[
            { name: "Scanner", value: scannerNames[Sent.Scanner] },
            { name: "Case number", value: Sent.VendorRxId },
            { name: "Scanner order", value: Sent.VendorOrderId },
            { name: "Carrier", value: Sent.OutboundCarrier },
            { name: "Tracking number", value: Sent.OutboundTrackingNumber },
            { name: "Products", value: Sent.Products },
            { name: "Shade", value: Sent.Shade },
            { name: "Teeth", value: Sent.ToothRange },
            { name: "Notes", value: Sent.Notes },
          ]}
        />
      )}
      {!Sent.IsAnswerReadable && <p className={styles.quiet}>The laboratory's last answer couldn't be read.</p>}
    </Part>
  );
}

export interface CaseBodyProps {
  one: Case;
  isPanel: boolean;
  onAutoNote: (at: number) => void;
  /** The button Dictate beside it, where there is one. */
  dictate?: ReactNode;
  onOpenVisit?: ((AptNum: number) => void) | undefined;
}
export function CaseBody({ one, isPanel, onAutoNote, dictate, onOpenVisit }: CaseBodyProps) {
  const online = one.window?.Glidewell;
  const main = (
    <>
      <Tracking one={one} isPanel={isPanel} />
      <Order one={one} isPanel={isPanel} onAutoNote={onAutoNote} dictate={dictate} />
      {online && <Products one={one} isPanel={isPanel} />}
    </>
  );
  const side = (
    <>
      <Visits one={one} isPanel={isPanel} onOpenVisit={onOpenVisit} />
      <Invoice one={one} isPanel={isPanel} />
      {online && <SentOnline online={online} isPanel={isPanel} />}
    </>
  );
  if (isPanel)
    return (
      <div className={styles.inPanel}>
        {main}
        {side}
      </div>
    );
  return (
    <div className={styles.body}>
      <div className={styles.column}>{main}</div>
      <div className={styles.column}>{side}</div>
    </div>
  );
}

/** The line behind the title: what it is for. */
export const aboutCase = (one: Case): string =>
  one.window?.Appointment?.ProcDescript || one.window?.PlannedAppointment?.ProcDescript || "";
export const dueShort = (time: string | null): string => shortDate(time?.slice(0, 10));
