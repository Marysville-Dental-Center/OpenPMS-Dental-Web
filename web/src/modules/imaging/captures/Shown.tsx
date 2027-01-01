// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody sees of an image before they decide about it, on the card and in each panel alike: the picture, whose it is as far as anybody
// knows, when and at which computer it was taken, and by whom.
import { type ReactNode, useCallback } from "react";
import type { Capture } from "../../../api/captures";
import { ApiError } from "../../../api/client";
import { useInPractice } from "../../../app/clock";
import type { Lists } from "../../../app/lists";
import { lettersOf, nameOf, type PatientRow } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { type Fact, Facts } from "../../../ui/Card";
import { shortDate, timeText } from "../../../ui/dates";
import { Face } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import styles from "./Captures.module.css";
import { type Pictures, usePicture } from "./pictures";
import { goneWords } from "./useWay";
import { aboutPerson, cameWords } from "./words";

export type CaptureLists = Lists<"Defs" | "Providers" | "Userods">;

export const notSeen = "Nobody decides about an image without having seen it.";

export function Stage({ capture, pictures }: { capture: Capture; pictures: Pictures }) {
  const picture = usePicture(pictures, capture.Image);
  let inside: ReactNode;
  if (!picture) inside = <Loading>Loading the image</Loading>;
  else if (picture.address)
    inside = (
      <img
        src={picture.address}
        alt="The X-ray that waits"
        // Not out of the browser as a file: the way out is Export, with its permission and its line in the log.
        draggable={false}
        onError={() => pictures.broken(capture.Image)}
      />
    );
  else {
    const { error } = picture;
    const code = error instanceof ApiError ? error.code : "";
    const { title, text } = troubleOf(error);
    inside = (
      <div className={styles.unseen} role="alert">
        <p>{code === "no_capture" ? goneWords : [`${title}.`.replace(/([.!?])\.$/, "$1"), text].join(" ").trim()}</p>
        <Button onPress={() => pictures.choose(capture.Image)}>Retry</Button>
      </div>
    );
  }
  return <div className={styles.stage}>{inside}</div>;
}

/** Whose it is. For one that was handed over again nobody is named as its patient. */
export function Whose({ capture, patient }: { capture: Capture; patient: PatientRow | undefined }) {
  if (!capture.IsPatientSure)
    return (
      <div className={styles.whose}>
        <strong>Nobody knows whose it is</strong>
        <span>
          {capture.Came === "Again"
            ? "The sensor handed it over once more. It may be of the patient before."
            : "It came without a patient."}
        </span>
      </div>
    );
  const name = patient ? nameOf(patient) : `Patient #${capture.PatNum}`;
  return (
    <div className={styles.person}>
      <Face letters={patient ? lettersOf(name) : "?"} />
      <div className={styles.whose}>
        <strong>{name}</strong>
        <span>
          {patient
            ? aboutPerson(patient)
            : "Not among the patients: deleted, or merged into another. Of a merged one it goes to the chart that was kept."}
        </span>
      </div>
    </div>
  );
}

/** 12/31/2026, 9:04 AM, in the practice's time. */
export function useTaken(): (capture: Pick<Capture, "DateTaken">) => { day: string; time: string } {
  const inPractice = useInPractice();
  return useCallback(
    ({ DateTaken }) => {
      const { day, minutes } = inPractice(DateTaken);
      return { day, time: timeText(minutes) };
    },
    [inPractice],
  );
}

export const userOf = ({ UserNum }: Capture, lists: CaptureLists | undefined): string =>
  lists?.Userods.find((one) => one.UserNum === UserNum)?.UserName ||
  (UserNum === null ? "Nobody knows" : `User ${UserNum}`);

export function CaptureFacts({
  capture,
  lists,
  more = [],
}: {
  capture: Capture;
  lists: CaptureLists | undefined;
  more?: readonly Fact[];
}) {
  const { day, time } = useTaken()(capture);
  const provider = lists?.Providers.find((one) => one.ProvNum === capture.ProvNum)?.Abbr;
  const facts: Fact[] = [
    {
      name: "Taken",
      value: `${shortDate(day)}, ${time}, at ${capture.Computer || `helper ${capture.Helper}`}${capture.IsTimeSure ? "" : ". By that computer's own clock, which may be wrong"}`,
    },
    { name: "By", value: userOf(capture, lists) },
    ...more,
    { name: "Why it waits", value: cameWords(capture) },
    ...(provider ? [{ name: "Provider", value: provider }] : []),
  ];
  return <Facts facts={facts} />;
}
