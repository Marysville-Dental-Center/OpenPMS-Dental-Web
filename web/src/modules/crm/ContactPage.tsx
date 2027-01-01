// SPDX-License-Identifier: AGPL-3.0-or-later
// One contact: who it is and how far along, a text to them, everything that was, and their details. docs/pages/crm.md.

import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { CallButton } from "../../app/call";
import { useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { openingOf } from "../../app/places";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import type { Day } from "../../ui/dates";
import { Face, Mark, type MarkKind } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Loading } from "../../ui/States";
import { TimeField } from "../../ui/TimeField";
import { ApartFields, ifRead, useWrongFields } from "../../ui/wrong";
import { LostField } from "./ActionBar";
import { AddChartPanel } from "./AddChartPanel";
import styles from "./Contact.module.css";
import { DetailsCard } from "./DetailsCard";
import { followUpFault, type Update } from "./details";
import { HistoryCard } from "./HistoryCard";
import { MergePanel } from "./MergePanel";
import { Trouble, wordsFor } from "./parts";
import { PicturesPanel, VersionsPanel } from "./SmallPanels";
import { chartLine, correctionsOf, patientLine } from "./status";
import { TextCard } from "./TextCard";
import { ofCalls, useAround, useCrmUsers } from "./use";
import { useContact, useReread } from "./use-contact";
import {
  bookedText,
  type Contact,
  callerId,
  contactName,
  type LostReason,
  numberBelow,
  phoneText,
  reachedText,
  reasonText,
  type Stage,
  stageText,
  statuses,
  statusOf,
} from "./words";

const markOf: Partial<Record<Stage, MarkKind>> = {
  New: "accent",
  Lead: "accent",
  NewPatient: "good",
  ExistingPatient: "good",
  Spam: "danger",
};

export function ContactPage({ ContactNum, isForText }: { ContactNum: number; isForText: boolean }) {
  const answer = useContact(ContactNum);
  const data = answer.data?.data;
  if (!data)
    return (
      <div className={styles.page}>
        <PageHead title="Contact" />
        {answer.error ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : (
          <Loading>Loading the contact</Loading>
        )}
      </div>
    );
  return <Known contact={data} etag={answer.data?.etag ?? data.ETag ?? null} isForText={isForText} />;
}

function Known({ contact, etag, isForText }: { contact: Contact; etag: string | null; isForText: boolean }) {
  const { ContactNum, IsNoCallerId, Phone, PatNum, Stage, OtherPhones = [], OpenInboxReasons = [] } = contact;
  const live = useApi("listCommLiveCalls", {}, { old: ofCalls }).data?.data;
  const around = useAround(live?.ServerDateTime);
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { select } = usePatient();
  const router = useRouter();
  const reread = useReread();
  const tell = useTell();
  const ask = useAsk();
  const unlink = useSave("unlinkCommContactPatient");

  const name = contactName(contact);
  const number = numberBelow(contact);
  const liveCall = live?.IsStale ? undefined : live?.Items.find((one) => one.ContactNum === ContactNum)?.CallNum;
  const openChart = async (patient: number) => {
    await select(patient);
    router.history.push(openingOf(patient));
  };
  const unlinkIt = async () => {
    const isSure = await ask({
      title: "Unlink this contact from its chart?",
      text: "The chart will not be matched to it again automatically.",
      yes: "Unlink",
    });
    if (!isSure) return;
    const saved = await unlink.save({ Path: { ContactNum } }, { etag });
    if (saved.ok) await reread();
    else tell({ kind: "danger", text: wordsFor(saved.error) });
  };
  const merge = () =>
    void open(
      <MergePanel
        into={contact}
        etag={etag}
        onDone={async () => {
          close();
          await reread();
        }}
        onClose={close}
      />,
    );
  const canAdd = Stage === "New" || Stage === "Lead";
  const add = () =>
    void open(
      <AddChartPanel
        contact={contact}
        etag={etag}
        onDone={async (patient) => {
          close();
          await reread();
          await openChart(patient);
        }}
        onClose={close}
      />,
    );
  const more: MenuEntries = [
    ...(PatNum
      ? [
          { text: "Open chart", onSelect: () => void openChart(PatNum) },
          { text: "Unlink from the chart...", ...missing("PatientEdit"), onSelect: () => void unlinkIt() },
        ]
      : []),
    { text: "Merge...", onSelect: merge },
  ];
  const aside = [
    number,
    !contact.FName?.trim() && !contact.LName?.trim() && PatNum && contact.PatientName
      ? "The name is from the chart"
      : "",
    // With a name of their own, that of the phone company says nothing more.
    !number && callerId(contact) ? `Caller ID: ${callerId(contact)}` : "",
    OtherPhones.length > 0 ? `Also: ${OtherPhones.map(phoneText).join(", ")}` : "",
    OpenInboxReasons.length > 0 ? `In the inbox: ${OpenInboxReasons.map(reasonText).join(", ")}` : "",
  ].filter(Boolean);
  const reached = reachedText(contact, around);
  const booked = bookedText(contact, around);
  const letters = [contact.FName, contact.LName].map((one) => one?.trim()[0] ?? "").join("");
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <Face letters={letters || "#"} size="large" />
        <div className={styles.who}>
          <div>
            <h1>{name}</h1>
            <Mark kind={markOf[Stage] ?? "plain"}>{stageText(Stage)}</Mark>
            {reached && <Mark>{reached}</Mark>}
            {booked && <Mark>{booked}</Mark>}
            {!IsNoCallerId && contact.IsOptedOut === true && <Mark kind="danger">Replied STOP</Mark>}
            {!IsNoCallerId && (contact.IsOptedOut ?? null) === null && <Mark>STOP status unknown</Mark>}
          </div>
          {aside.length > 0 && <span className={styles.quiet}>{aside.join(" \u00b7 ")}</span>}
        </div>
        {!IsNoCallerId && (
          <span className={styles.end}>
            <CallButton numbers={[{ name: "Number", number: Phone && phoneText(Phone) }]} who={name} />
            {PatNum ? (
              <Button kind="primary" onPress={() => void openChart(PatNum)}>
                Open chart
              </Button>
            ) : (
              <Button
                kind="primary"
                why={canAdd ? undefined : "Only new numbers and leads are added. Mark this number as a Lead first."}
                {...missing("PatientEdit")}
                onPress={add}
              >
                Add to Open PMS...
              </Button>
            )}
            <MenuButton icon="more" iconAfter={undefined} iconOnly entries={more}>
              More
            </MenuButton>
          </span>
        )}
      </header>
      <StatusRow contact={contact} etag={etag} now={around.now} />
      <PatientRow contact={contact} />
      <div className={styles.columns}>
        <div className={styles.main}>
          {!IsNoCallerId && Phone && may("TextMessageSend") && (
            <TextCard
              contact={contact}
              around={around}
              isFirst={isForText}
              onOpenChart={() => PatNum && void openChart(PatNum)}
            />
          )}
          <HistoryCard
            contact={contact}
            around={around}
            liveCall={liveCall}
            onVersions={(NoteNum) => void open(<VersionsPanel NoteNum={NoteNum} around={around} onClose={close} />)}
            onPictures={(TextNum, pictures) =>
              void open(<PicturesPanel TextNum={TextNum} PatNum={PatNum ?? null} pictures={pictures} onClose={close} />)
            }
          />
        </div>
        {IsNoCallerId ? (
          <Card title="Details">
            <p>Calls without caller ID are grouped here and can't be given a name. Use Add a number for the caller.</p>
          </Card>
        ) : (
          <ApartFields>
            <DetailsCard contact={contact} etag={etag} onMerge={merge} />
          </ApartFields>
        )}
      </div>
    </div>
  );
}

/** How far along, whose it is, and when to call again. Each saves by itself. */
function StatusRow({ contact, etag, now }: { contact: Contact; etag: string | null; now: number }) {
  const { ContactNum, IsNoCallerId, Stage, LostReason, AssignedUserNum, FollowUpAt } = contact;
  const [isAskingWhy, setAskingWhy] = useState(false);
  const classify = useSave("classifyCommContact");
  const update = useSave("updateCommContact");
  const reread = useReread();
  const tell = useTell();
  const { users, nameOf } = useCrmUsers();
  const is = statusOf(Stage);
  const sortAs = async (stage: Stage, why?: LostReason) => {
    const saved = await classify.save({
      Path: { ContactNum },
      Body: { Stage: stage, ...(why && { LostReason: why }) },
    });
    if (!saved.ok) return tell({ kind: "danger", text: wordsFor(saved.error) });
    setAskingWhy(false);
    await reread();
  };
  const change = async (Body: Update) => {
    const saved = await update.save({ Path: { ContactNum }, Body }, { etag });
    if (saved.ok) await reread();
    else tell({ kind: "danger", text: wordsFor(saved.error) });
    return saved.ok;
  };
  const shown = statuses.filter(({ stage }) => !IsNoCallerId || ["New", "Spam", "Business"].includes(stage));
  return (
    <div className={styles.row}>
      <MenuButton
        busy={classify.isSaving}
        entries={shown.map(({ stage, text }) => ({
          text,
          isChecked: stage === is,
          onSelect: () => {
            if (stage === "Lost") setAskingWhy(true);
            else if (stage !== is) void sortAs(stage);
          },
        }))}
      >
        {`Status: ${statuses.find(({ stage }) => stage === is)?.text ?? is}`}
      </MenuButton>
      {(isAskingWhy || is === "Lost") && (
        <>
          <LostField value={isAskingWhy ? null : (LostReason ?? null)} onChange={(why) => void sortAs("Lost", why)} />
          {isAskingWhy && <Button onPress={() => setAskingWhy(false)}>Cancel</Button>}
        </>
      )}
      {IsNoCallerId ? (
        <span className={styles.quiet}>
          Calls that hid their number are collected here, from many people. There is no number to call back: add notes
          to the calls themselves.
        </span>
      ) : (
        <>
          <MenuButton
            busy={update.isSaving}
            entries={[
              { text: "Nobody", isChecked: !AssignedUserNum, onSelect: () => void change({ AssignedUserNum: null }) },
              ...users.map(({ number, name }) => ({
                text: name,
                isChecked: number === AssignedUserNum,
                onSelect: () => void change({ AssignedUserNum: number }),
              })),
            ]}
          >
            {`Assigned to: ${AssignedUserNum ? nameOf(AssignedUserNum) || `#${AssignedUserNum}` : "Nobody"}`}
          </MenuButton>
          {/* A new one for another time, so that what is typed begins with it. */}
          <ApartFields key={FollowUpAt}>
            <FollowUp at={FollowUpAt ?? null} now={now} onSave={change} />
          </ApartFields>
        </>
      )}
    </div>
  );
}

const nineOClock = 9 * 60;

function FollowUp({
  at,
  now,
  onSave,
}: {
  at: string | null;
  now: number;
  onSave: (update: Update) => Promise<boolean>;
}) {
  const { inPractice } = useAround(undefined);
  const timeAt = useTimeAt();
  const was = at ? inPractice(at) : undefined;
  const [day, setDay] = useState<Day | null>(was?.day ?? null);
  const [minutes, setMinutes] = useState<number | null>(was?.minutes ?? null);
  const [fault, setFault] = useState<string>();
  const fields = useWrongFields();
  const set = () => {
    const unread = fields.refuse();
    if (unread) return setFault(unread);
    if (!day) return setFault("Enter the follow-up's date.");
    const next = timeAt(day, minutes ?? nineOClock);
    const wrong = followUpFault(next, now);
    setFault(wrong);
    if (!wrong) void onSave({ FollowUpAt: next });
  };
  return (
    <>
      <span className={styles.beside}>
        <DateField
          label="Follow up"
          value={day}
          onChange={ifRead((next) => {
            setDay(next);
            setFault(undefined);
          })}
          fault={fault}
        />
      </span>
      <TimeField label="Follow-up time" labelHidden value={minutes} onChange={ifRead(setMinutes)} />
      <Button onPress={set}>Set</Button>
      {at && (
        <Button kind="subtle" onPress={() => void onSave({ FollowUpAt: null })}>
          Clear
        </Button>
      )}
      {at && Date.parse(at) <= now && <Mark kind="danger">Due</Mark>}
    </>
  );
}

/** What the chart says about them, and how to put it right. */
function PatientRow({ contact }: { contact: Contact }) {
  const classify = useSave("classifyCommContact");
  const reread = useReread();
  const tell = useTell();
  const line = patientLine(contact) || chartLine(contact);
  const corrections = correctionsOf(contact);
  if (!line) return null;
  return (
    <div className={styles.row}>
      <span>{line}</span>
      {corrections.map(({ text, stage }) => (
        <Button
          key={stage}
          kind="subtle"
          busy={classify.isSaving}
          onPress={async () => {
            const saved = await classify.save({
              Path: { ContactNum: contact.ContactNum },
              Body: { Stage: stage, IsCorrection: true },
            });
            if (saved.ok) await reread();
            else tell({ kind: "danger", text: wordsFor(saved.error) });
          }}
        >
          {text}
        </Button>
      ))}
    </div>
  );
}
