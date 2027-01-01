// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of Edit patient: its sections one below the other, and the line of their names that leads to each.
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useOpenPanel } from "../../../app/panels";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { CheckField, TextField } from "../../../ui/Field";
import { Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { mapOf, noAddress, referredFrom } from "./choices";
import styles from "./Edit.module.css";
import { EditField, isBox } from "./EditField";
import { type Form, tiesOf } from "./form";
import { type EditLists, isOn } from "./lists";
import { NewSite } from "./NewSite";
import { RelationshipRows } from "./RelationshipRows";
import { inLines } from "./said";
import {
  billingSameLock,
  type FieldShown,
  referredFromLock,
  type SectionName,
  sectionNames,
  sectionsOf,
} from "./sections";
import { type Opened, usePatientForm } from "./usePatientForm";
import { NewZip, useZip, ZipField } from "./ZipField";

/** What is around the form: a panel, or a page. */
export interface ShellProps {
  title: string;
  message: ReactNode;
  isSaving: boolean;
  isUnsaved: boolean;
  /** Without it the patient can only be read. */
  onSave?: () => Promise<boolean>;
  children: ReactNode;
}
export type Shell = (props: ShellProps) => ReactNode;

export function EditPatient({
  first,
  lists,
  isNew = false,
  onSaved,
  shell,
  level,
  begin,
}: {
  first: Opened;
  lists: EditLists;
  isNew?: boolean;
  onSaved: (answer: Schemas["PatientEdit"], notes: readonly string[]) => void;
  shell: Shell;
  level: 2 | 3;
  /** The section that one goes to at first. */
  begin?: SectionName | undefined;
}) {
  const { form, save, saysFaults, lock, fault, automation, ...state } = usePatientForm({
    first,
    lists,
    isNew,
    onSaved,
  });
  const body = useRef<HTMLDivElement>(null);
  /** Counts the saves that didn't go through: each is a look of its own at what is wrong. */
  const [stops, setStops] = useState(0);
  const saveIt = async () => {
    const isSaved = await save();
    if (!isSaved) setStops((count) => count + 1);
    return isSaved;
  };
  // To the field that is wrong, or else to the first one that is missing; once, and never later while somebody is in another field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only after a save
  useEffect(() => {
    if (stops === 0 || (fault && !fault.field)) return;
    const place = fault ? `[data-field="${fault.field}"]` : ':has(> [aria-invalid="true"])';
    const control = body.current?.querySelector(place)?.querySelector<HTMLElement>("input, select, textarea, button");
    control?.focus();
    control?.scrollIntoView({ block: "center" });
  }, [stops]);
  const locked = blockedText(lock);
  return shell({
    ...state,
    title: isNew ? "New patient" : "Edit patient",
    message: fault ? (
      <Bar kind="danger">{inLines([fault.title, fault.text].filter(Boolean).join(". "))}</Bar>
    ) : (
      locked && <Bar kind="info">{locked}</Bar>
    ),
    ...(!locked && { onSave: saveIt }),
    children: (
      <div ref={body} className={styles.form}>
        <Sections form={form} saysFaults={saysFaults} level={level} begin={begin} />
        {automation}
      </div>
    ),
  });
}

function Sections({
  form,
  saysFaults,
  level,
  begin,
}: {
  form: Form;
  saysFaults: boolean;
  level: 2 | 3;
  begin: SectionName | undefined;
}) {
  const { answer, lists, now, change, say } = form;
  const all = sectionsOf(answer, lists);
  const names = sectionNames.filter((name) => all[name]);
  const zip = useZip(now, lists.ZipCodes, change);
  const [isSiteNew, setSiteNew] = useState(false);
  const id = useId();
  const idOf = (name: SectionName) => `${id}${name.replaceAll(" ", "-")}`;
  const show = ({ field, label }: FieldShown) => (
    <EditField
      key={field}
      form={form}
      field={field}
      label={label}
      zip={field === "Zip" && <Zip form={form} label={label} zip={zip} />}
    />
  );
  const actions: Partial<Record<SectionName, ReactNode>> = {
    Name: <span className={styles.quiet}>{`Patient Number ${answer.Patient.PatNum}`}</span>,
    "Address and phone": (
      <>
        <MapButton form={form} />
        <Same form={form} box="Address" />
      </>
    ),
    "Public health": (
      <Button
        kind="subtle"
        icon={isSiteNew ? "up" : "add"}
        aria={{ "aria-expanded": isSiteNew }}
        onPress={() => setSiteNew(!isSiteNew)}
        {...form.missing("Setup")}
      >
        Add a site
      </Button>
    ),
    "Billing and providers": (
      <Same form={form} box="BillingAndProviders" lock={billingSameLock(answer, now, form.lists, form.missing)} />
    ),
  };
  /** What stands below the fields of a section. */
  const below: Partial<Record<SectionName, ReactNode>> = {
    "Address and phone": (
      <>
        <NewZip now={now} zip={zip} all={lists.ZipCodes} region={form.region} onChange={change} />
        <div className={styles.boxes}>
          {answer.SameForFamily.AddressSuperFamily !== undefined && (
            <Same form={form} box="AddressSuperFamily" label="Same for entire super family" />
          )}
          <Same form={form} box="Phones" label="Phones same for entire family" />
          <Same form={form} box="Notes" of="Address and Phone Notes" />
        </div>
      </>
    ),
    "Public health": isSiteNew && <NewSite form={form} onClose={() => setSiteNew(false)} />,
    Other: <Same form={form} box="ArriveEarly" of="Ask To Arrive Early" />,
  };
  const contents = (name: SectionName) => {
    const fields = all[name] ?? [];
    const boxes = fields.filter(({ field }) => isBox(field));
    return (
      <>
        <div className={styles.grid}>
          {fields.filter(({ field }) => !isBox(field)).map(show)}
          {name === "Billing and providers" && <ReferredFrom form={form} />}
        </div>
        {boxes.length > 0 && <div className={styles.boxes}>{boxes.map(show)}</div>}
        {below[name]}
      </>
    );
  };
  const hasRequired = (name: SectionName) =>
    form.required.some(({ field }) =>
      field === "ReferredFrom" ? name === "Billing and providers" : all[name]?.some((one) => one.field === field),
    );
  return (
    <>
      <Jump names={names} idOf={idOf} begin={begin} starred={names.filter(hasRequired)} />
      {names.map((name) => (
        <div key={name} id={idOf(name)} className={styles.part}>
          {name === "Relationships" ? (
            <div data-field="Guardians">
              <RelationshipRows form={form} onFault={say} saysFault={saysFaults} level={level} />
            </div>
          ) : (
            <Section
              title={name}
              level={level}
              actions={actions[name] && <span className={styles.actions}>{actions[name]}</span>}
            >
              {contents(name)}
            </Section>
          )}
        </div>
      ))}
    </>
  );
}

function Zip({ form, label, zip }: { form: Form; label: string; zip: ReturnType<typeof useZip> }) {
  const { now, lists, change, say } = form;
  const { required, fault } = tiesOf(form, "Zip");
  return (
    <ZipField
      label={label}
      now={now}
      all={lists.ZipCodes}
      onChange={change}
      zip={zip}
      onFault={(text) => say(text, "Zip")}
      required={required}
      fault={fault}
    />
  );
}

/** A box that copies its group to the whole family. */
function Same({
  form: { now, change },
  box,
  label = "Same for entire family",
  of,
  lock = {},
}: {
  form: Form;
  box: keyof Form["now"]["Same"];
  label?: string;
  /** The field that it is for, where that isn't the whole section. */
  of?: string;
  lock?: Blocked;
}) {
  const reason = blockedText(lock);
  const content = (
    <>
      {of && <span className={styles.quiet}>{of}:</span>}
      <CheckField
        label={label}
        checked={now.Same[box] === true}
        onChange={(is) => change({ Same: { ...now.Same, [box]: is } })}
        readOnly={reason !== undefined}
      />
      {reason && <span className={styles.quiet}>{reason}</span>}
    </>
  );
  return of ? (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't stand in a line with others
    <div className={styles.same} role="group" aria-label={of}>
      {content}
    </div>
  ) : (
    <div className={styles.same}>{content}</div>
  );
}

/** What is there. Another source is added at once and comes after the others, as in the Windows app. */
function ReferredFrom({ form }: { form: Form }) {
  const { answer, lists, missing } = form;
  const { required, fault } = tiesOf(form, "ReferredFrom");
  const lock = referredFromLock(answer, missing);
  const [isOpen, setOpen] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const openPanel = useOpenPanel();
  /** As it is when a panel over it is done. */
  const latest = useRef(form);
  latest.current = form;
  const [isWatched, setWatched] = useState(false);
  const PatNum = answer.Patient.PatNum ?? 0;
  const attached = useApi("getPatientReferrals", { Path: { PatNum } }, { isOn: isWatched }).data?.data.RefAttaches;
  const now = attached?.map((one) => `${one.RefAttachNum} ${one.ETag}`).join();
  const before = useRef(now);
  useEffect(() => {
    if (before.current !== undefined && before.current !== now) latest.current.refresh();
    before.current = now;
  }, [now]);
  const showAll = () => {
    setWatched(true);
    void openPanel("referrals-patient", { PatNum }, { comesBack: true, keepsPage: true });
  };
  const box = useRef<HTMLDivElement>(null);
  /** What had the focus goes with the part: the button that opened it takes it. */
  const shut = () => {
    if (box.current?.contains(document.activeElement))
      box.current.querySelector<HTMLElement>("[aria-expanded=true]")?.focus();
    setOpen(false);
  };
  const select = () => {
    shut();
    const onPick = (source: Parameters<typeof form.refer>[0]) => void refer(source);
    void openPanel("referrals", { onPick }, { comesBack: true, keepsPage: true });
  };
  const shown = lists.Referrals.filter(
    (one) => !one.IsHidden && (one.IsPreferred || !isOn(lists, "ShowPreferedReferrals")),
  );
  const sources = shown.map((one) => ({
    value: one.ReferralNum,
    text: [[one.LName, one.FName].filter(Boolean).join(", "), one.Title].filter(Boolean).join(", ") || one.BusinessName,
    about: [one.PatNum ? "Patient" : one.IsDoctor ? "Doctor" : "", one.LName && one.BusinessName]
      .filter(Boolean)
      .join(", "),
  }));
  const refer = async (source: Parameters<typeof form.refer>[0] | undefined) => {
    if (!source) return;
    setBusy(true);
    if (await latest.current.refer(source)) shut();
    setBusy(false);
  };
  return (
    <div ref={box} className={styles.half} data-field="ReferredFrom">
      <TextField
        label="Referred From"
        value={referredFrom(answer, lists)}
        onChange={() => {}}
        readOnly
        required={required}
        fault={fault}
        after={
          <Button
            kind="subtle"
            icon={isOpen ? "up" : "add"}
            iconOnly
            busy={isBusy}
            aria={{ "aria-expanded": isOpen }}
            onPress={() => setOpen(!isOpen)}
            {...lock}
          >
            Add who referred
          </Button>
        }
      />
      {isOpen && (
        <PickField
          label="Add a source"
          none="Choose a source"
          hint="It is added at once, without Save."
          readOnly={isBusy}
          value={null}
          choices={sources}
          onChange={(ReferralNum) => void refer(shown.find((one) => one.ReferralNum === ReferralNum))}
        />
      )}
      <div className={styles.actions}>
        {isOpen && (
          <Button kind="subtle" busy={isBusy} onPress={select}>
            Select Referral
          </Button>
        )}
        <Button kind="subtle" onPress={showAll}>
          All referrals
        </Button>
      </div>
    </div>
  );
}

function MapButton({ form: { now, lists, say } }: { form: Form }) {
  if (!isOn(lists, "ShowFeatureGoogleMaps")) return null;
  const open = () => {
    const address = mapOf(now);
    if (address) window.open(address, "_blank", "noopener,noreferrer");
    else say(noAddress);
  };
  return (
    <Button kind="subtle" icon="open" onPress={open}>
      Map
    </Button>
  );
}

/** The names of the sections. The one that one is at is marked. */
function Jump({
  names,
  idOf,
  begin,
  starred,
}: {
  names: readonly SectionName[];
  idOf: (name: SectionName) => string;
  begin: SectionName | undefined;
  /** With a field that is required. */
  starred: readonly SectionName[];
}) {
  const [at, setAt] = useState<SectionName>("Name");
  const place = useRef({ names, idOf });
  place.current = { names, idOf };
  const count = names.length;
  /** Somebody has just gone to one: what passes by on the way isn't meant. */
  const isGoing = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: anew when a section comes or goes
  useEffect(() => {
    const { names, idOf } = place.current;
    const parts = names.map((name) => ({ name, element: document.getElementById(idOf(name)) }));
    const seen = new Set<Element>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) seen.add(target);
          else seen.delete(target);
        }
        const first = parts.find(({ element }) => element && seen.has(element));
        if (first && Date.now() - isGoing.current > 300) setAt(first.name);
      },
      // A narrow band below the names
      { rootMargin: "-40% 0px -55% 0px" },
    );
    for (const { element } of parts) if (element) watch.observe(element);
    return () => watch.disconnect();
  }, [count]);
  const own = useRef<HTMLElement>(null);
  const go = (name: SectionName) => {
    isGoing.current = Date.now();
    const part = document.getElementById(idOf(name));
    // The names stay at the top, in one row or two, and cover nothing.
    if (part) part.style.scrollMarginTop = `${(own.current?.offsetHeight ?? 0) + 2}px`;
    part?.scrollIntoView({ block: "start" });
    part?.querySelector<HTMLElement>("input:enabled, select:enabled, textarea, button")?.focus({ preventScroll: true });
    setAt(name);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it opens
  useEffect(() => {
    if (begin) go(begin);
  }, []);
  return (
    <nav ref={own} className={styles.jump} aria-label="Sections">
      {names.map((name) => (
        <button
          key={name}
          type="button"
          className={styles.to}
          aria-current={name === at ? "true" : undefined}
          onClick={() => go(name)}
        >
          {name}
          {starred.includes(name) && <span aria-hidden>*</span>}
        </button>
      ))}
    </nav>
  );
}
