// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a link works, asked with what is typed where the vendor's rules allow it. Nothing of a patient goes out.
import { type ReactNode, useState } from "react";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { dollars } from "../../../ui/money";
import { faultText } from "../asking";
import { keyOf, valueAt } from "./link";
import { get, type Now, type Window } from "./windows";

export function useTests({
  window,
  now,
  program,
  isRestricted,
}: {
  window: Window;
  now: Now;
  program: number;
  isRestricted: boolean;
}) {
  const [said, setSaid] = useState<ReactNode>("");
  const link = useSave("testSystemProgramLink");
  const usps = useSave("testPostalAddressCheck");
  const postcards = useSave("testPostcardAccount");
  const pdmp = useSave("testPdmpSetup");
  const erx = useSave("testErxClinic");
  const ask = useAsk();
  const { whole, draft, clinic } = now;
  const typed = (name: string, at = clinic) => draft.secrets[keyOf(at, name)]?.trim() || undefined;
  const given = <Value,>(name: string, value: Value | undefined) => (value === undefined ? {} : { [name]: value });
  const tell = (isGood: boolean, words: string): boolean => {
    setSaid(words);
    return isGood;
  };
  const isNewAt = (name: string) => get(now, name) !== valueAt(whole, { ...draft, values: {} }, clinic, name);

  const test = async (): Promise<boolean> => {
    setSaid("");
    if (window.test === "usps") {
      const text =
        "It sends one fixed, public test address (not a patient's) to USPS. It counts as one lookup against the office's quota and may be billed. Continue?";
      if (!(await ask({ title: "Test connection?", text, yes: "Test", isCareful: true }))) return false;
      const Body = {
        ...given("ConsumerKey", get(now, "Consumer Key").trim() || undefined),
        ...given("ConsumerSecret", typed("Consumer Secret", 0)),
        Environment: get(now, "Environment") === "Testing" ? ("Testing" as const) : ("Production" as const),
      };
      const sent = await usps.save({ Body });
      if (!sent.ok) return tell(false, `Not connected. ${faultText(sent.error)}`);
      return sent.data.IsAccepted ? tell(true, "Connected.") : tell(false, `Not connected. ${sent.data.Reason ?? ""}`);
    }
    if (window.test === "postcards") {
      const Body = {
        ClinicNum: clinic,
        ...given("ApiKey", typed("API Key")),
        ...given("ApiSecret", typed("API Secret")),
        Environment: get(now, "Environment") === "Production" ? ("Production" as const) : ("Sandbox" as const),
        ChildReference: get(now, "Child Reference").trim(),
      };
      const sent = await postcards.save({ Body });
      if (!sent.ok) return tell(false, `Failed. ${faultText(sent.error)}`);
      const { Environment, MoneyOnAccount } = sent.data;
      const money = typeof MoneyOnAccount === "number" ? ` Money on account: ${dollars(MoneyOnAccount)}` : "";
      return tell(true, `Connected (${Environment}).${money}`);
    }
    if (window.test === "erx") {
      const Body = {
        ClinicNum: clinic,
        ...(isNewAt("DoseSpot Environment") && {
          Environment: get(now, "DoseSpot Environment") === "Staging" ? ("Staging" as const) : ("Production" as const),
        }),
        ...given("SubscriptionKey", typed("DoseSpot Subscription Key", 0)),
        ...(isNewAt("DoseSpot Clinic ID") && given("ClinicId", get(now, "DoseSpot Clinic ID").trim() || undefined)),
        ...given("ClinicKey", typed("DoseSpot Clinic Key")),
      };
      const sent = await erx.save({ Body });
      if (!sent.ok) return tell(false, `DoseSpot test failed: ${faultText(sent.error)}`);
      return sent.data.IsAccepted
        ? tell(true, "DoseSpot accepted the keys and your DoseSpot user ID.")
        : tell(false, `DoseSpot test failed: ${sent.data.Reason ?? ""}`);
    }
    if (window.test === "pdmp") {
      const ProgName = whole?.ProgName === "Bamboo" ? ("Bamboo" as const) : ("PDMP" as const);
      const sent = await pdmp.save({ Body: { ProgName, ClinicNum: clinic } });
      if (!sent.ok) return tell(false, faultText(sent.error));
      setSaid(
        <>
          <p>With the settings as they are saved. No patient data was sent.</p>
          <ul>
            {sent.data.Items.map(({ StateAbbr, Check, Level, Message }) => (
              <li key={`${StateAbbr} ${Check} ${Message}`}>
                {[StateAbbr, Level === "Ok" ? "" : `${Level}:`, Message].filter(Boolean).join(" ")}
              </li>
            ))}
          </ul>
        </>,
      );
      return sent.data.Items.every(({ Level }) => Level !== "Error");
    }
    const Values = Object.fromEntries(
      Object.entries(draft.credentials).flatMap(([key, value]) => {
        const [at, name = ""] = key.split("|");
        return Number(at) === clinic && value ? [[name, value]] : [];
      }),
    );
    const sent = await link.save({
      Path: { ProgramNum: program },
      Body: { ClinicNum: clinic, ...(Object.keys(Values).length > 0 && { Values }) },
    });
    if (!sent.ok) return tell(false, faultText(sent.error));
    const words = sent.data.Passed ? "It works." : `It doesn't work. ${sent.data.Message ?? ""}`;
    return tell(sent.data.Passed, `${words} The test uses the other settings as they are saved.`);
  };
  return {
    canTest: window.test !== undefined && program > 0 && !(isRestricted && clinic === 0),
    isTesting: link.isSaving || usps.isSaving || postcards.isSaving || pdmp.isSaving || erx.isSaving,
    said,
    test,
  };
}
