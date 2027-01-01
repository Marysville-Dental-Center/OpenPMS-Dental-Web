// SPDX-License-Identifier: AGPL-3.0-or-later
// Whom the API sends a carrier's claims to, in Edit Carrier (FormCarrierEdit.Payer.cs, OpenPmsApiCarrierPayer.cs).
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { faultText } from "../asking";
import setup from "../Setup.module.css";
import { OnePayer } from "./Payers";

const wayOfSending =
  "Claims sent electronically go to the OpenPMS API, which sends each one electronically, by fax or by mail as the payer's channel order says.";
const noPayer =
  "No payer serves this carrier yet: the OpenPMS API makes one when a claim with its electronic ID is sent; a carrier without one is added in Clearinghouse Payers.";

/** Only while the API is the usual clearinghouse for dental claims. `CarrierNum` 0: one that isn't saved yet. */
export function CarrierPayer({ CarrierNum }: { CarrierNum: number }) {
  const { lists } = useLists("Prefs", "Clearinghouses");
  const { missingAny, isKnown } = useRights();
  const { open } = useSidePanel();
  const usual = Number(prefOf(lists?.Prefs ?? [], "ClearinghouseDefaultDent"));
  const isOurs =
    lists?.Clearinghouses.find(({ ClearinghouseNum }) => ClearinghouseNum === usual)?.CommBridge === "OpenPmsApi";
  const blocked = missingAny(["ClaimSend", "ClaimView", "InsuranceVerification"]);
  const { data, error, refetch } = useApi(
    "listClearinghousePayers",
    { Query: { CarrierNum } },
    {
      isOn: isOurs && CarrierNum > 0 && isKnown && !blocked.needs && !blocked.why,
      old: { types: ["clearinghouse.payer.*"] },
    },
  );
  if (!isOurs) return null;
  const payer = data?.data.Items.find(({ CarrierNums = [] }) => CarrierNums.includes(CarrierNum));
  const isNone = CarrierNum === 0 || (data && !payer);
  return (
    <section aria-label="Payer">
      <h3>Payer</h3>
      <p className={setup.quiet}>{isNone ? noPayer : wayOfSending}</p>
      {error && (
        <p role="alert">
          {faultText(error)} <Button onPress={() => void refetch()}>Try again</Button>
        </p>
      )}
      {!isNone && !error && (
        <Button
          {...blocked}
          {...(!payer && !blocked.needs && { why: "The payer is being read." })}
          onPress={() => {
            if (!payer) return;
            void open(
              (close) => (
                <OnePayer PayerNum={payer.PayerNum} name={payer.Name} onSaved={() => void refetch()} onClose={close} />
              ),
              {
                name: `payer ${payer.PayerNum}`,
                comesBack: true,
              },
            );
          }}
        >
          {payer ? `Payer: ${payer.Name}` : "Payer"}
        </Button>
      )}
    </section>
  );
}
