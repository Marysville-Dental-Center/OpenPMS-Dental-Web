// SPDX-License-Identifier: AGPL-3.0-or-later
// "Move Appointment?", and in the same place what the new place brings with it, each with its tick. The Windows app asks one after the other.
import { useState } from "react";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { timeText, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Charge, Why } from "../act/BreakPart";
import { type Breaking, breakingOf, type Kind, type Subject, toDo } from "../act/rules";
import { type Appointment, type BookLists, lengthOf } from "../book/answers";
import { type Brings, patternFor } from "./rules";

/** What was ticked. `Pattern` only when the length changes. */
export interface Choice {
  hasArrival: boolean;
  hasProviders: boolean;
  Pattern?: string;
  /** With `breaks`: how it was broken first. */
  breaking?: Breaking;
  hasCommlog?: boolean;
}

export interface MoveAsked {
  appointment: Appointment;
  name: string;
  from: string;
  to: string;
  brings: Brings;
  /** The right is there, and the time isn't locked. */
  mayChangeLength: boolean;
  /** From the pinboard: it gets its first place, or leaves one on another day. */
  isPinned?: boolean;
  /** The practice wants it broken before it goes to another day. */
  breaks?: { one: Subject; kinds: readonly Kind[]; hasCommlog: boolean } | undefined;
}

export function MoveQuestion({
  asked,
  lists,
  step,
  onAnswer,
}: {
  asked: MoveAsked;
  lists: BookLists;
  step: number;
  onAnswer: (choice: Choice | null) => void;
}) {
  const { appointment, name, from, to, brings, mayChangeLength } = asked;
  const { arrival, providers } = brings;
  const [isArrival, setArrival] = useState(true);
  const [isProviders, setProviders] = useState(providers?.isUsual ?? false);
  const [isLength, setLength] = useState(true);
  const { lists: times, error } = useLists("ProcedureCodes", "ProcCodeNotes");
  const today = useToday();
  const { breaks } = asked;
  const [breaking, setBreaking] = useState(() => breakingOf(breaks?.kinds ?? []));
  const [isCommlog, setCommlog] = useState(true);
  const all = times && { ...times, Prefs: lists.Prefs, Providers: lists.Providers };
  const why = breaks && (all ? toDo(breaking, all, today) : "The practice's codes are still being read.");

  const nameOf = (number: number | null | undefined) =>
    lists.Providers.find((one) => one.ProvNum === number)?.Abbr || "nobody";
  const changes = [
    providers?.ProvNum !== undefined && `provider to ${nameOf(providers.ProvNum)}`,
    providers?.ProvHyg !== undefined && `hygienist to ${nameOf(providers.ProvHyg)}`,
  ]
    .filter(Boolean)
    .join(" and ");
  const hasProviders = providers !== undefined && (providers.isAsked ? isProviders : true);
  const pattern =
    times && providers && mayChangeLength && hasProviders
      ? patternFor(
          appointment.CodeNums,
          {
            ProvNum: providers.ProvNum ?? appointment.ProvNum,
            ProvHyg: providers.ProvHyg === undefined ? appointment.ProvHyg : providers.ProvHyg,
          },
          times,
          lists.Prefs,
          step,
        )
      : appointment.Pattern;
  const isOther = pattern !== appointment.Pattern;
  const [length, before] = [lengthOf({ Pattern: pattern }), lengthOf(appointment)];
  const arrive =
    arrival && arrival.time !== null
      ? `Ask patient to arrive ${arrival.minutes} minutes early at ${timeText(arrival.time)}`
      : null;
  const isReading = providers !== undefined && mayChangeLength && !times && !error;
  return (
    <Dialog
      title={asked.isPinned ? "Put it in the book?" : "Move Appointment?"}
      onClose={() => onAnswer(null)}
      buttons={
        <>
          <Button
            kind="primary"
            {...(why && { why })}
            {...(isReading && { why: "The length for the new provider is being looked up." })}
            onPress={() =>
              onAnswer({
                hasArrival: arrival !== undefined && (arrival.isAsked ? isArrival : true),
                hasProviders,
                ...(isOther && isLength && { Pattern: pattern }),
                ...(breaks && { breaking, hasCommlog: breaks.hasCommlog && isCommlog }),
              })
            }
          >
            {asked.isPinned ? "Put it there" : breaks ? "Break and move" : "Move"}
          </Button>
          <Button onPress={() => onAnswer(null)}>Cancel</Button>
        </>
      }
    >
      <p>
        <strong>{name}</strong>
        <br />
        {from ? `From ${from} to ${to}` : to}
      </p>
      {breaks && all && (
        <>
          <p>It goes to another day, so it is broken first.</p>
          <Why kinds={breaks.kinds} breaking={breaking} onChange={setBreaking} />
          <Charge one={breaks.one} lists={all} breaking={breaking} onChange={setBreaking} />
          {breaks.hasCommlog && <CheckField label="Write a commlog" checked={isCommlog} onChange={setCommlog} />}
        </>
      )}
      {changes &&
        (providers?.isAsked ? (
          <CheckField label={`Change ${changes}`} checked={isProviders} onChange={setProviders} />
        ) : (
          <p>{`This changes the ${changes}.`}</p>
        ))}
      {isOther && (
        <CheckField
          label={
            length === before
              ? "Change the provider's time within it for the new provider"
              : `Change length for new provider: ${length} instead of ${before} minutes`
          }
          checked={isLength}
          onChange={setLength}
        />
      )}
      {arrive &&
        (arrival?.isAsked ? (
          <CheckField label={arrive} checked={isArrival} onChange={setArrival} />
        ) : (
          <p>{`${arrive}.`}</p>
        ))}
    </Dialog>
  );
}
