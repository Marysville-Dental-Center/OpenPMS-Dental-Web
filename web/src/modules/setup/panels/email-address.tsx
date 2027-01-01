// SPDX-License-Identifier: AGPL-3.0-or-later
// One e-mail address with its servers, password and sign-in, for other modules: My settings has that of each person (File > User Email
// Address, FormEmailAddressEdit).
import { useLists } from "../../../app/lists";
import { useAddressBlocked } from "../../../app/ownAddress";
import type { PanelProps } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Locked, Nothing } from "../../../ui/States";
import { faultText } from "../asking";
import { AddressPanel } from "../manage/EmailAddresses";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** One that is there, or a new one that belongs to this user. */
    "email-address": { EmailAddressNum: number } | { UserNum: number };
  }
}

export default function EmailAddress({ inputs, onClose }: PanelProps<"email-address">) {
  const { lists, error, refetch } = useLists("EmailAddresses", "Userods");
  const { isKnown, may } = useRights();
  const blocked = useAddressBlocked();
  const number = "EmailAddressNum" in inputs ? inputs.EmailAddressNum : undefined;
  const row = lists?.EmailAddresses.find(({ EmailAddressNum }) => EmailAddressNum === number);
  const allowed = blocked(row ?? ("UserNum" in inputs ? inputs : {}));
  const isOff = Boolean(allowed.needs || allowed.why);
  // A new one can't be looked at: without the permission there is nothing to show.
  if (lists && isKnown && (row || (number === undefined && !isOff)))
    return (
      <AddressPanel
        row={row}
        lists={lists}
        readOnly={isOff}
        mayHaveUser={false}
        hasCertificates={may("Setup")}
        forUser={"UserNum" in inputs ? inputs.UserNum : null}
        userName={(user) => lists.Userods.find(({ UserNum }) => UserNum === user)?.UserName ?? ""}
        onClose={onClose}
      />
    );
  return (
    <Panel title="Email Address" onClose={onClose}>
      {error ? (
        <Failed title={faultText(error)} onRetry={refetch} />
      ) : !lists || !isKnown ? (
        <Loading />
      ) : number === undefined ? (
        <Locked {...allowed} />
      ) : (
        <Nothing>This address isn't there any more.</Nothing>
      )}
    </Panel>
  );
}
