// SPDX-License-Identifier: AGPL-3.0-or-later
// Internal OID Registry: the root of the practice and what stands below it. Nothing is stored before Save (FormOIDRegistryInternal.cs).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ask as readNow } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { Fields, TextField } from "../../../ui/Field";
import { faultText, useSaid } from "../asking";
import { ListPage } from "../ListPage";
import { freshRoot, hasOwn, type Ids, idTypes, isLegacy, isOid, recommended, withRoot } from "./identifiers";
import { most, useIds } from "./tables";

const words = {
  Root: "Root of the practice",
  LabOrder: "Lab order",
  Patient: "Patient",
  Provider: "Provider",
  CqmItem: "Quality measure item",
  Problem: "Problem",
  Appointment: "Appointment",
  InsPlan: "Insurance plan",
  Procedure: "Procedure",
} as const;
const notOne =
  "Not a valid OID. Use numbers separated by periods, such as 1.3.6.1.4.1.99999.1, with no leading zeros, at most 64 characters.";

const idsOf = (rows: readonly Schemas["OIDInternal"][] = []): Ids =>
  Object.fromEntries(
    idTypes.map((type) => [type, rows.find((one) => one.IDType === type)?.IDRoot ?? ""]),
  ) as unknown as Ids;
const isSame = (one: Ids, other: Ids) => idTypes.every((type) => one[type] === other[type]);

export function Identifiers() {
  const answer = useIds();
  const stored = answer.data?.data.Items;
  return (
    <ListPage
      title="Internal OID Registry"
      where="Setup > Chart > EHR"
      about="Under these numbers the practice's records go out in documents and messages."
      isReady={stored !== undefined}
      error={answer.error}
      onRetry={() => void answer.refetch()}
    >
      <Form stored={idsOf(stored)} />
    </ListPage>
  );
}

/** What is typed goes by what was there when one began. What others store since shows only as long as nothing is typed. */
function Form({ stored: newest }: { stored: Ids }) {
  const memory = useQueryClient();
  const [stored, setStored] = useState(newest);
  const [ids, setIds] = useState(stored);
  const [root, setRoot] = useState(stored.Root);
  const [trouble, setTrouble] = useState("");
  if (isSame(ids, stored) && root === stored.Root && !isSame(newest, stored)) {
    setStored(newest);
    setIds(newest);
    setRoot(newest.Root);
  }
  const { missing, may } = useRights();
  const { save, isSaving } = useSave("saveOidInternals", { record: "the identifiers" });
  const ask = useAsk();
  const choose = useChoose();
  const said = useSaid();
  const readOnly = !may("Setup");
  const changed = idTypes.filter((type) => ids[type] !== stored[type]);
  useUnsaved(changed.length > 0);
  const wrong = idTypes.some((type) => ids[type] !== "" && !isOid(ids[type]));
  const take = async (next: string) => {
    if (next === ids.Root) return;
    if (
      ids.Root &&
      !(await ask({
        title: "Replace the current root?",
        text: "Identifiers already sent to HL7 and CCD trading partners use the current root, so tell them about the new one before the next message goes out.",
        yes: "Replace",
        isCareful: true,
      }))
    )
      return;
    const own = hasOwn(ids)
      ? await choose({
          title: "Some rows hold values that were set by hand",
          text: "Replace them with values under the new root?",
          choices: [
            { value: "keep", label: "Keep them" },
            { value: "replace", label: "Replace them" },
          ],
        })
      : "keep";
    if (own === null) return;
    setIds(withRoot(ids, next, own === "replace"));
    setRoot(next);
  };
  const store = async () => {
    setTrouble("");
    // The list has no version, so what is about to be changed is looked at once more.
    let now: Ids;
    try {
      now = idsOf((await readNow("listOIDInternals", most)).data.Items);
    } catch (error) {
      return setTrouble(faultText(error));
    }
    const others = changed.filter((type) => now[type] !== stored[type] && now[type] !== ids[type]);
    // One's own stay. What others changed beside them comes in, and a second Save goes over what is named here.
    const mine = { ...now, ...Object.fromEntries(changed.map((type) => [type, ids[type]])) } as Ids;
    setStored(now);
    setIds(mine);
    if (others.length > 0)
      return setTrouble(
        `Someone else has changed this just now: ${others.map((type) => `${words[type]} is ${now[type] || "empty"}`).join(", ")}. Yours still stands here; saving again puts it in place of theirs.`,
      );
    const saved = await save({ Body: { Items: changed.map((IDType) => ({ IDType, IDRoot: ids[IDType] })) } });
    if (saved.ok) setStored(mine);
    said(saved, "The identifiers are saved.");
    void memory.invalidateQueries({ queryKey: ["listOIDInternals"] });
  };
  return (
    <>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {!ids.Root ? (
        <Bar kind="warning">
          There is no OID root stored. Generate one, or enter the one that your organization registered.
        </Bar>
      ) : (
        isLegacy(ids.Root) && (
          <Bar kind="warning">
            This root was issued by the previous software vendor. Changing it changes the identifiers that HL7 and CCD
            trading partners may already hold, so tell them before you change it.
          </Bar>
        )
      )}
      <Fields>
        <TextField
          label="Root OID"
          hint="For example 1.3.6.1.4.1.<PEN>.1"
          maxLength={64}
          value={root}
          fault={root && !isOid(root) ? notOne : null}
          readOnly={readOnly}
          onChange={setRoot}
        />
        <div>
          <Button
            {...missing("Setup")}
            why={root === ids.Root ? "It is the root already." : isOid(root) ? undefined : notOne}
            onPress={() => void take(root)}
          >
            Enter Root
          </Button>{" "}
          <Button {...missing("Setup")} onPress={() => void take(freshRoot())}>
            Generate Root
          </Button>
        </div>
      </Fields>
      <Fields>
        {idTypes
          .filter((type) => type !== "Root")
          .map((type) => (
            <TextField
              key={type}
              label={words[type]}
              hint={ids.Root ? `Recommended: ${recommended(ids.Root, type)}` : undefined}
              maxLength={255}
              value={ids[type]}
              fault={ids[type] && !isOid(ids[type]) ? notOne : null}
              readOnly={readOnly}
              onChange={(next) => setIds({ ...ids, [type]: next.trim() })}
            />
          ))}
      </Fields>
      <div>
        <Button
          kind="primary"
          busy={isSaving}
          {...missing("Setup")}
          why={changed.length === 0 ? "Nothing is changed." : wrong ? notOne : undefined}
          onPress={() => void store()}
        >
          Save
        </Button>
      </div>
    </>
  );
}
