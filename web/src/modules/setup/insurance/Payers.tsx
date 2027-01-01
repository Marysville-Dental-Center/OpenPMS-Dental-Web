// SPDX-License-Identifier: AGPL-3.0-or-later
// Clearinghouse Payers (FormClearinghousePayers.cs, FormClearinghousePayerEdit.cs): whom the API sends claims to, and how each is reached.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { type ListRows, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { PickManyField } from "../../../ui/PickField";
import { faultText, useListsAgain, useSaid, versionFor } from "../asking";
import { SwitchCell } from "../EditList";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import setup from "../Setup.module.css";
import {
  carrierNotes,
  channelWords,
  idsIn,
  lostWith,
  type Payer,
  type PayerDraft,
  payerBody,
  payerChange,
  payerDraft,
  payerFault,
  sourcesOf,
} from "./clearing";
import styles from "./Insurance.module.css";

type PayerId = ListRows["ElectIDs"];
const automaticText = "Send this payer's claims automatically, without staff sending each one from Claims to Send?";
const isMedicaid = (ids: readonly string[], payerIds: readonly PayerId[]): boolean =>
  ids.some((id) => payerIds.find(({ PayorID }) => PayorID === id)?.IsMedicaid);
/** Only where claims go to the payer electronically the setting changes something. */
const isElectronic = ({ Channels }: Payer): boolean =>
  Channels.some(({ Channel, Transactions }) => Channel === "Electronic" && Transactions.includes("Claims837"));

export function Payers() {
  const { lists, error, refetch } = useLists("Carriers", "ElectIDs");
  const answer = useApi(
    "listClearinghousePayers",
    { Query: { Limit: 1000 } },
    { old: { types: ["clearinghouse.payer.*"] } },
  );
  const { missing, may } = useRights();
  const { close } = useSidePanel();
  const update = useSave("updateClearinghousePayer");
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const payers = answer.data?.data.Items;
  const nameOf = (key: number) => lists?.Carriers.find(({ CarrierNum }) => CarrierNum === key)?.CarrierName;
  const carriersOf = ({ CarrierNums = [] }: Payer) => CarrierNums.map(nameOf).filter(Boolean).join(", ");
  const again = () => void answer.refetch();
  const setAutomatic = async (row: Payer, isOn: boolean) => {
    if (isOn && !(await ask({ title: "Send claims automatically?", text: automaticText, yes: "Send them" }))) return;
    const Body = { ElectronicClaims: isOn ? ("Automatic" as const) : ("Held" as const) };
    const Path = { PayerNum: row.PayerNum };
    const { etag, fault } = await versionFor<object>(() => askApi("getClearinghousePayer", { Path }), row, Body);
    if (fault) tell({ kind: "danger", text: fault });
    else said(await update.save({ Path, Body }, { etag }));
    again();
  };
  return (
    <Rows<Payer, PayerDraft>
      title="Clearinghouse Payers"
      where="Setup > Family / Insurance"
      one="payer"
      about="Send claims automatically: otherwise each claim to the payer waits in Claims to Send until someone sends it. It applies only to payers that are reached electronically."
      rows={lists && payers && inOrder(payers, ({ Name }) => [Name])}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        again();
      }}
      allowed={missing("CarrierEdit")}
      rowKey={({ PayerNum }) => PayerNum}
      nameOf={({ Name }) => Name}
      wordsOf={(row) => [row.Name, ...row.PayerIds, carriersOf(row)]}
      actions={<Link to="/setup/insurance/payer-ids">Other clearinghouses' payer IDs</Link>}
      columns={[
        { id: "name", head: "Payer", kind: "show", show: ({ Name }) => Name },
        { id: "ids", head: "Payer IDs", kind: "show", show: ({ PayerIds }) => PayerIds.join(", ") },
        {
          id: "medicaid",
          head: "Medicaid",
          kind: "show",
          isExtra: true,
          show: ({ PayerIds }) => (isMedicaid(PayerIds, lists?.ElectIDs ?? []) ? "Yes" : ""),
        },
        { id: "carriers", head: "Carriers", kind: "show", isExtra: "wide", show: carriersOf },
        {
          id: "channels",
          head: "Channels",
          kind: "show",
          isExtra: true,
          show: ({ Channels }) => Channels.map(({ Channel, State }) => `${Channel} (${State})`).join(", "),
        },
        {
          id: "automatic",
          head: "Send Claims Automatically",
          kind: "show",
          show: (row) =>
            isElectronic(row) && (
              <SwitchCell
                name={`Send claims automatically: ${row.Name}`}
                isOn={row.ElectronicClaims !== "Held"}
                why={may("CarrierEdit") ? undefined : "It needs the permission Carrier Edit."}
                onChange={(isOn) => void setAutomatic(row, isOn)}
              />
            ),
        },
      ]}
      panelOf={(row) => {
        if (!lists) return null;
        const own = { lists, readOnly: !may("CarrierEdit"), onSaved: again, onClose: close };
        if (!row) return <PayerPanel {...own} payer={undefined} etag={null} />;
        const inputs = { Path: { PayerNum: row.PayerNum } };
        return (
          <Opened name="getClearinghousePayer" inputs={inputs} title="Edit Payer" about={row.Name} onClose={close}>
            {(payer, etag) => <PayerPanel {...own} payer={payer} etag={etag} />}
          </Opened>
        );
      }}
    />
  );
}

/** One payer over the panel of its carrier. */
export function OnePayer({
  PayerNum,
  name,
  onSaved,
  onClose,
}: {
  PayerNum: number;
  name: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { lists } = useLists("Carriers", "ElectIDs");
  const { may } = useRights();
  if (!lists) return null;
  return (
    <Opened
      name="getClearinghousePayer"
      inputs={{ Path: { PayerNum } }}
      title="Edit Payer"
      about={name}
      onClose={onClose}
    >
      {(payer, etag) => (
        <PayerPanel
          lists={lists}
          payer={payer}
          etag={etag}
          readOnly={!may("CarrierEdit")}
          onSaved={onSaved}
          onClose={onClose}
        />
      )}
    </Opened>
  );
}

function PayerPanel({
  payer,
  etag,
  lists,
  readOnly,
  onSaved,
  onClose,
}: {
  payer: Payer | undefined;
  etag: string | null;
  lists: { Carriers: readonly ListRows["Carriers"][]; ElectIDs: readonly PayerId[] };
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const create = useSave("createClearinghousePayer");
  const update = useSave("updateClearinghousePayer");
  const medicaid = useSave("markElectIDsMedicaid");
  const again = useListsAgain();
  const ask = useAsk();
  const [first] = useState(() => payerDraft(payer, isMedicaid(payer?.PayerIds ?? [], lists.ElectIDs)));
  const isOwn = !payer || (payer.IsPracticeAdded ?? false);
  const nameOf = (key: number) => lists.Carriers.find(({ CarrierNum }) => CarrierNum === key)?.CarrierName;
  const sources = sourcesOf(payer, nameOf);
  /** What was typed here goes with the first carrier, which is asked about. */
  const choose = async (draft: PayerDraft, set: (change: Partial<PayerDraft>) => void, keys: readonly number[]) => {
    const lost = lostWith(draft, keys);
    const text = `This payer's address and tax ID will come from its carriers in Edit Carrier. Copy anything you still need into Edit Carrier. ${lost}`;
    if (lost && !(await ask({ title: "Take the address from the carriers?", text, yes: "Continue", isCareful: true })))
      return;
    set(carriersTo(draft, keys));
  };

  const save = async (draft: PayerDraft): Promise<string | null | undefined> => {
    if (payer && draft.isAutomatic && !first.isAutomatic)
      if (!(await ask({ title: "Send claims automatically?", text: automaticText, yes: "Send them" })))
        return undefined;
    let key = payer?.PayerNum ?? 0;
    if (payer) {
      const Body = payerChange(draft, first);
      if (Object.keys(Body).length > 0) {
        const saved = await update.save({ Path: { PayerNum: key }, Body }, { etag });
        if (!saved.ok) return faultText(saved.error);
      }
    } else {
      const saved = await create.save({ Body: { Name: draft.Name.trim(), ...payerBody(draft) } });
      if (!saved.ok) return faultText(saved.error);
      key = saved.data.PayerNum;
    }
    onSaved();
    const ids = [...(idsIn(draft.ids) ?? [])];
    const isOther = draft.isMedicaid !== first.isMedicaid || (draft.isMedicaid && draft.ids !== first.ids);
    if (isOther) {
      const Body = { PayerNum: key, PayerIds: ids, PayerName: draft.Name.trim(), IsMedicaid: draft.isMedicaid };
      const sent = await medicaid.save({ Body });
      again("ElectIDs");
      if (!sent.ok) return `The payer is saved, Medicaid is not. ${faultText(sent.error)}`;
    }
    return null;
  };
  return (
    <RecordPanel<PayerDraft>
      title={payer ? "Edit Payer" : "Add Payer"}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => payerFault(draft, !payer)}
      onSave={save}
      isSaving={create.isSaving || update.isSaving || medicaid.isSaving}
      onClose={onClose}
      fields={(draft) => {
        const hasCarriers = draft.CarrierNums.length > 0;
        // Carriers that aren't saved yet: what they bring is known after the save.
        const isNewChoice = JSON.stringify(draft.CarrierNums) !== JSON.stringify(first.CarrierNums);
        const theirs = { readOnly: hasCarriers, isOff: hasCarriers && isNewChoice };
        return [
          { kind: "text", name: "Name", label: "Name", required: true, maxLength: 100, readOnly: Boolean(payer) },
          {
            kind: "text",
            name: "ids",
            label: "Payer IDs",
            hint: isOwn ? "With commas between them" : "They come from its carriers",
            readOnly: !isOwn,
          },
          { kind: "text", name: "fax", label: "Claims fax number", hint: "000-000-0000" },
          {
            kind: "own",
            label: "carriers",
            show: (_, set) => (
              <PickManyField
                label="Carriers"
                things="carriers"
                none="None"
                hint={hasCarriers ? "A payer with carriers takes its address and tax ID from them." : undefined}
                readOnly={readOnly}
                values={new Set(draft.CarrierNums)}
                choices={inOrder(lists.Carriers, ({ CarrierName }) => [CarrierName]).map((one) => ({
                  value: one.CarrierNum,
                  text: one.CarrierName,
                  about: one.ElectID,
                  isHidden: one.IsHidden,
                }))}
                onChange={(values) => void choose(draft, set, [...values])}
              />
            ),
          },
          {
            kind: "own",
            label: "notes",
            show: () => (
              <ul aria-label="About its carriers" className={styles.channels}>
                {carrierNotes(
                  lists.Carriers.filter(({ CarrierNum }) => draft.CarrierNums.includes(CarrierNum)),
                  isOwn ? (idsIn(draft.ids) ?? []) : (payer?.PayerIds ?? []),
                ).map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            ),
          },
          {
            kind: "own",
            label: "after",
            isOff: !theirs.isOff,
            show: () => (
              <p className={setup.quiet}>The address and the tax ID in use with these carriers are shown after Save.</p>
            ),
          },
          {
            kind: "text",
            name: "Address",
            label: "Address",
            maxLength: 100,
            ...theirs,
            ...(hasCarriers && { hint: sources.address }),
          },
          { kind: "text", name: "Address2", label: "Address2", maxLength: 100, ...theirs },
          { kind: "text", name: "City", label: "City", maxLength: 100, ...theirs },
          { kind: "text", name: "State", label: "ST", maxLength: 2, ...theirs },
          { kind: "text", name: "Zip", label: "Zip", maxLength: 10, ...theirs },
          { kind: "text", name: "tax", label: "Tax ID", ...theirs, hint: hasCarriers ? sources.tax : "00-0000000" },
          {
            kind: "own",
            label: "order",
            isOff: draft.order.length < 2,
            show: (_, set) => (
              <section aria-label="Order of the channels" className={styles.stack}>
                <h3>Order of the channels</h3>
                <ol className={styles.order}>
                  {draft.order.map((channel, at) => (
                    <li key={channel}>
                      <span>{channel}</span>
                      {!readOnly && at > 0 && (
                        <Button
                          kind="subtle"
                          onPress={() => {
                            const order = draft.order.filter((one) => one !== channel);
                            set({ order: [...order.slice(0, at - 1), channel, ...order.slice(at - 1)] });
                          }}
                        >
                          {`${channel} earlier`}
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            ),
          },
          {
            kind: "switch",
            name: "isAutomatic",
            label: "Send claims automatically",
            isOff: !payer || !isElectronic(payer),
          },
          { kind: "switch", name: "isMedicaid", label: "Medicaid" },
          { kind: "note", name: "Notes", label: "Notes", rows: 3 },
        ];
      }}
    >
      {payer && (
        <section aria-label="Channels">
          <h3>Channels</h3>
          {payer.Channels.length === 0 ? (
            <p>None yet: a payer is reached by fax or mail once it has a number or address.</p>
          ) : (
            <ul className={styles.channels}>
              {channelWords(payer).map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </section>
      )}
    </RecordPanel>
  );
}

/** With the first carrier the payer's own address and tax ID go, and without the last one theirs. */
const carriersTo = (draft: PayerDraft, CarrierNums: readonly number[]): Partial<PayerDraft> => {
  const isOther = draft.CarrierNums.length > 0 !== CarrierNums.length > 0;
  return { CarrierNums, ...(isOther && { Address: "", Address2: "", City: "", State: "", Zip: "", tax: "" }) };
};
