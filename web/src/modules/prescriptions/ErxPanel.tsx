// SPDX-License-Identifier: AGPL-3.0-or-later
// Electronic Rx: the prescribing service's own page, in a window of its own, as it may not stand within this one. Here is whose it is, for
// whom, and what has come from it when one is done there.
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useAutomations } from "../../app/automations/useAutomations";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import type { PanelProps } from "../../app/panels";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import { blockedWords, openWindow, showThere } from "./otherWindow";
import styles from "./Prescriptions.module.css";
import { isStaff } from "./rx";
import { useReadAgain } from "./useReadAgain";
import { wordsFor } from "./words";

/** Only these are worth a word; the others say that there was nothing to ask, or nobody to ask for. */
const notAsked: Partial<Record<Schemas["ErxAsked"], string>> = {
  Paused: "The prescribing service asked for a pause.",
  Incomplete: "The patient's consent couldn't be renewed: something is missing that the prescribing service asks for.",
  Rejected: "The prescribing service refused the practice's keys or the user's ID.",
  Unreachable: "The prescribing service didn't answer.",
  Failed: "The prescribing service gave an answer that can't be read.",
};
const countText = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What to say after it was asked what is new. */
export function newsOf({ Prescriptions, Counts, PatientStatus }: Schemas["ErxRefreshed"]): {
  kind: "done" | "danger";
  text: string;
} {
  const fault = notAsked[PatientStatus];
  if (fault) return { kind: "danger", text: `${fault} What was prescribed there isn't in the Chart yet.` };
  const added = Prescriptions?.New.length ?? 0;
  const waiting = Counts
    ? [
        Counts.PendingPrescriptions &&
          countText(Counts.PendingPrescriptions, "pending prescription", "pending prescriptions"),
        Counts.RefillRequests && countText(Counts.RefillRequests, "refill request", "refill requests"),
        Counts.TransactionErrors && countText(Counts.TransactionErrors, "transaction error", "transaction errors"),
      ].filter(Boolean)
    : [];
  const came =
    added > 0
      ? `${countText(added, "prescription", "prescriptions")} came into the Chart.`
      : Prescriptions?.Changed
        ? "The prescriptions in the Chart are up to date."
        : "Nothing new came into the Chart.";
  return {
    kind: "done",
    text: [came, waiting.length > 0 && `Waiting there: ${waiting.join(", ")}.`].filter(Boolean).join(" "),
  };
}

export function ErxPanel({ inputs, onClose }: PanelProps<"erx">) {
  const { PatNum, Page = "Patient" } = inputs;
  const { lists, error, refetch } = useLists("Providers");
  const me = useApi("getAuthMe", {}).data?.data;
  const { rows, error: patientError, refetch: readPatient } = usePatients([PatNum]);
  const patient = rows?.[0];
  const title = Page === "Patient" ? "Electronic Rx" : "Refill Requests and Transaction Errors";
  const trouble = error ?? patientError;
  if (lists && me && patient)
    return (
      <Service
        title={title}
        PatNum={PatNum}
        Page={Page}
        ClinicNum={patient.ClinicNum ?? 0}
        name={nameOf(patient)}
        PriProv={patient.PriProv || null}
        providers={lists.Providers}
        isForSomebody={Page === "Patient" && isStaff(me.User, lists.Providers)}
        onClose={onClose}
      />
    );
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed
          title={troubleOf(trouble).title}
          onRetry={() => {
            refetch();
            void readPatient();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Service({
  title,
  PatNum,
  Page,
  ClinicNum,
  name,
  PriProv,
  providers,
  isForSomebody,
  onClose,
}: {
  title: string;
  PatNum: number;
  Page: "Patient" | "RefillsErrors";
  ClinicNum: number;
  name: string;
  PriProv: number | null;
  providers: NonNullable<ReturnType<typeof useLists<"Providers">>["lists"]>["Providers"];
  /** Somebody of the staff says for which provider. */
  isForSomebody: boolean;
  onClose: () => void;
}) {
  const tell = useTell();
  const blocked = useRights().missing("RxCreate");
  const opening = useSave("openErxPage");
  const refreshing = useSave("refreshErx");
  const readAgain = useReadAgain();
  const automations = useAutomations({ screens: () => [], readAgain: () => {} });
  const persons = providers.filter((one) => !one.IsHidden && !one.IsNotPerson);
  const [ProvNum, setProvNum] = useState(persons.some((one) => one.ProvNum === PriProv) ? PriProv : null);
  const [isOpened, setOpened] = useState(false);
  const [trouble, setTrouble] = useState("");

  const open = async () => {
    setTrouble("");
    if (isForSomebody && !ProvNum) return setTrouble("Please select a provider.");
    const opened = openWindow();
    if (!opened) return setTrouble(blockedWords);
    const Body = { PatNum, ClinicNum, Page, ...(isForSomebody && ProvNum && { ProvNum }) };
    const answer = await opening.save({ Body });
    if (!answer.ok) {
      opened.close();
      return setTrouble(wordsFor(answer.error));
    }
    if (showThere(opened, answer.data.Url)) setOpened(true);
    else setTrouble("The service gave no address that can be opened.");
  };
  const close = async () => {
    if (!isOpened) return onClose();
    setTrouble("");
    const answer = await refreshing.save({ Body: { PatNum, ClinicNum, IsForced: true } });
    if (!answer.ok) {
      // It closes with the next try: what came is asked for again when the Chart is opened.
      setOpened(false);
      return setTrouble(`${wordsFor(answer.error)} What was prescribed there may not be in the Chart yet.`);
    }
    readAgain();
    tell(newsOf(answer.data));
    if (answer.data.Prescriptions?.New.length) await automations.run(PatNum, [{ Trigger: "RxCreate" }]);
    onClose();
  };
  return (
    <Panel
      title={title}
      about={name}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button
            kind={isOpened ? "plain" : "primary"}
            icon="open"
            {...blocked}
            busy={opening.isSaving}
            onPress={() => void open()}
          >
            {isOpened ? "Open Again" : "Open in Its Own Window"}
          </Button>
          {isOpened && (
            <Button kind="primary" busy={refreshing.isSaving} onPress={() => void close()}>
              Close
            </Button>
          )}
        </>
      }
      onClose={() => void close()}
    >
      <div className={styles.panel}>
        <Bar kind="info">
          {Page === "Patient"
            ? `That page belongs to DoseSpot, for ${name}. What is prescribed there comes into the Chart when you close it here.`
            : "That page belongs to DoseSpot. It shows the refill requests and the errors of all patients."}
        </Bar>
        {isForSomebody && (
          <PickField
            label="Provider"
            hint="For whom you prescribe there."
            value={ProvNum}
            choices={persons.map((one) => ({
              value: one.ProvNum,
              short: one.Abbr,
              text: [one.FName, one.LName].filter(Boolean).join(" ") || one.Abbr,
            }))}
            onChange={setProvNum}
          />
        )}
        {isOpened && (
          <p role="status">
            It is open in its own window. When you are done there, close that window, and then choose Close here.
          </p>
        )}
      </div>
      {automations.dialog}
    </Panel>
  );
}
