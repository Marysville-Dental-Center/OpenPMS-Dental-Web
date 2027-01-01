// SPDX-License-Identifier: AGPL-3.0-or-later
// "Move Appointment?", and in the same place what the new place brings with it, each with its tick. The Windows app asks one after the other.
import { useState } from "react";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { timeText } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { type Appointment, type BookLists, lengthOf } from "../book/answers";
import { type Brings, patternFor } from "./rules";

/** What was ticked. `Pattern` only when the length changes. */
export interface Choice {
  hasArrival: boolean;
  hasProviders: boolean;
  Pattern?: string;
}

export interface MoveAsked {
  appointment: Appointment;
  name: string;
  from: string;
  to: string;
  brings: Brings;
  /** The right is there, and the time isn't locked. */
  mayChangeLength: boolean;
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
      title="Move Appointment?"
      onClose={() => onAnswer(null)}
      buttons={
        <>
          <Button
            kind="primary"
            {...(isReading && { why: "The length for the new provider is being looked up." })}
            onPress={() =>
              onAnswer({
                hasArrival: arrival !== undefined && (arrival.isAsked ? isArrival : true),
                hasProviders,
                ...(isOther && isLength && { Pattern: pattern }),
              })
            }
          >
            Move
          </Button>
          <Button onPress={() => onAnswer(null)}>Cancel</Button>
        </>
      }
    >
      <p>
        <strong>{name}</strong>
        <br />
        {`From ${from} to ${to}`}
      </p>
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
