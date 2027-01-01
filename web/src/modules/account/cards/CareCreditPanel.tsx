// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit for one patient: the offer or the application, whether there is an account, reports, promotions, and what was done (FormCareCredit). And
// the page on which the patient pays by themselves (ControlAccount:1372).
import { useState } from "react";
import { type CareCreditAsking, careCreditStatus, mayNotApply, useCareCredit } from "../../../app/careCredit";
import { useClinicHere } from "../../../app/clinicHere";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { fixFirst } from "../../../ui/wrong";
import styles from "../claims/Claim.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import { isByProvider, merchantState } from "./careCreditSetup";

interface Patient {
  PatNum: number;
  /** "Demo, Ines" */
  who: string;
  PriProv: number | null | undefined;
  ClinicNum: number | null | undefined;
}

/** The patient estimated balance stands there; any other amount can be typed. */
export function SelfService({ balance, onClose, ...patient }: Patient & { balance: Cents; onClose: () => void }) {
  const [amount, setAmount] = useState<Cents | null>(balance > 0 ? balance : null);
  const [isWrong, setWrong] = useState(false);
  const { start, isOpening } = useCareCredit();
  const title = "CareCredit Self-Service Link";
  const { lists, error } = useLists("Programs", "ProgramProperties", "Providers", "Prefs");
  const byProvider = lists !== undefined && isByProvider(lists);
  const merchants = useApi("listCareCreditMerchants", {}, { isOn: byProvider });
  const [chosen, setChosen] = useState<number | null>(null);
  const own = patient.PriProv ?? 0;
  const isUsable = (ProvNum: number) =>
    merchantState(merchants.data?.data.Items ?? [], ProvNum, patient.ClinicNum ?? 0) === "Usable";
  // Where it can't be known the server decides, as it does in any case.
  const isOther = byProvider && merchants.data !== undefined && !isUsable(own);
  const others = (lists?.Providers ?? []).filter((one) => !one.IsHidden && isUsable(one.ProvNum));
  const isLoading = (!lists && !error) || (byProvider && merchants.isPending);
  const why = isWrong
    ? fixFirst
    : isLoading
      ? "One moment: CareCredit's setup is looked at."
      : isOther && chosen === null
        ? "Select a provider first."
        : undefined;
  const go = () => {
    onClose();
    void start(
      {
        LandingPage: "PR",
        PatNum: patient.PatNum,
        ClinicNum: patient.ClinicNum ?? 0,
        ProvNum: isOther ? (chosen ?? 0) : own,
        PurchaseAmount: toDollars(amount ?? 0),
      },
      { title },
    );
  };
  return (
    <Panel
      title={title}
      about={patient.who}
      onClose={onClose}
      buttons={
        <Button kind="primary" busy={isOpening} why={why} onPress={go}>
          OK
        </Button>
      }
    >
      <MoneyField
        label="Amount"
        value={amount}
        min={0}
        onChange={(next, fault) => {
          setWrong(fault !== null);
          setAmount(next);
        }}
      />
      {isOther && (
        <>
          <Bar kind="warning">
            {`Provider '${lists?.Providers.find(({ ProvNum }) => ProvNum === own)?.Abbr ?? ""}' does not have a usable Merchant Number. ${
              others.length > 0
                ? "Select a different provider."
                : "No providers with CareCredit Merchant Numbers found."
            }`}
          </Bar>
          {others.length > 0 && (
            <PickField
              label="Provider"
              value={chosen}
              choices={others.map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }))}
              onChange={setChosen}
            />
          )}
        </>
      )}
    </Panel>
  );
}

/** CareCredit.IsStaffApplicationRestricted; the program has no Apply there. */
const notHere =
  "At this location, staff may not submit CareCredit applications for patients. The patient must apply directly with CareCredit.";

export function CareCreditPanel({ onClose, ...patient }: Patient & { onClose: () => void }) {
  const { PatNum } = patient;
  const { lists, error } = useLists("Programs", "ProgramProperties", "Providers", "Clinics", "Prefs", "PatFieldDefs");
  const clinics = useClinics(lists);
  const merchants = useApi("listCareCreditMerchants", {});
  const account = useApi("getAccountModule", { Path: { PatNum }, Query: { Parts: ["PatFields"] } });
  const { missing } = useRights();
  const { start, isOpening } = useCareCredit();
  // The one that one works in, and not the patient's (FormCareCredit, ComboBoxClinicPicker). The self-service link keeps the patient's.
  const here = useClinicHere();
  const [other, setClinic] = useState<number | null>(null);
  const clinic = other ?? here ?? 0;
  const [chosen, setChosen] = useState<number | null>(null);
  const wrong = error ?? merchants.error ?? account.error;
  if (!lists || !clinics || here === undefined || !merchants.data || !account.data)
    return (
      <Panel title="CareCredit" about={patient.who} onClose={onClose}>
        {wrong ? <Bar kind="danger">{wordsOf(wrong)}</Bar> : <Loading />}
      </Panel>
    );
  const byProvider = isByProvider(lists);
  const numbers = merchants.data.data.Items;
  const stateOf = (ProvNum: number) => merchantState(numbers, ProvNum, clinic);
  const providers = lists.Providers.filter((one) => !one.IsHidden && stateOf(one.ProvNum) !== undefined);
  const first = providers.find(({ ProvNum }) => ProvNum === patient.PriProv) ?? providers[0];
  const provider = providers.find(({ ProvNum }) => ProvNum === chosen) ?? first;
  const isClosed = byProvider && provider !== undefined && stateOf(provider.ProvNum) === "Closed";
  const status = careCreditStatus(account.data.data.PatFields ?? [], lists) ?? "";
  const isApproved = status.toLowerCase() === "pre-approved";
  const go = (asking: Omit<CareCreditAsking, "ClinicNum" | "ProvNum">, title: string) =>
    void start(
      { ...asking, ClinicNum: clinic, ProvNum: (byProvider ? provider?.ProvNum : patient.PriProv) ?? 0 },
      { title, onDone: () => void account.refetch() },
    );
  const off =
    byProvider && !provider
      ? { why: "No provider has a merchant number at this clinic." }
      : isClosed
        ? { why: "The merchant number is closed." }
        : {};
  const admin = missing("Setup");
  return (
    <Panel title="CareCredit" about={patient.who} onClose={onClose}>
      <div className={styles.panel}>
        {status && <p>{`CareCredit: ${status}`}</p>}
        {clinics.isOn && (
          <PickField
            label="Clinic"
            value={clinic}
            choices={[{ value: 0, text: "Unassigned" }, ...clinics.choices(clinic)]}
            readOnly={!byProvider}
            onChange={(next) => setClinic(next ?? 0)}
          />
        )}
        {byProvider && (
          <PickField
            label="Provider"
            value={provider?.ProvNum ?? null}
            choices={providers.map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }))}
            onChange={setChosen}
          />
        )}
        {isClosed && <Bar kind="warning">CareCredit has closed this merchant number.</Bar>}
        <div>
          <Button
            kind="primary"
            busy={isOpening}
            {...(mayNotApply(clinic, lists) ? { why: notHere } : off)}
            onPress={() =>
              go({ LandingPage: isApproved ? "QS" : "AP", PatNum, EstimatedFeeAmount: 1 }, "CareCredit, application")
            }
          >
            {isApproved ? "Accept or decline the offer" : "Apply"}
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            onPress={() => go({ LandingPage: "LU", ServiceType: "L", PatNum }, "CareCredit, lookup")}
          >
            Lookup
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            onPress={() => go({ LandingPage: "HM", ServiceType: "R" }, "CareCredit, reports")}
          >
            Reports
          </Button>
        </div>
        <div>
          <Button
            busy={isOpening}
            {...off}
            {...((admin.needs || admin.why) && admin)}
            onPress={() =>
              go({ LandingPage: "HM", ServiceType: "A", IsProvOverride: byProvider }, "CareCredit, promotions")
            }
          >
            Promotions
          </Button>
        </div>
        <Link to="/billing/card-transactions?view=carecredit">Transactions</Link>
      </div>
    </Panel>
  );
}
