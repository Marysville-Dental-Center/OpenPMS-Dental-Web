// SPDX-License-Identifier: AGPL-3.0-or-later
// The number beside CRM in the header: how many contacts wait in the inbox.
import { useCount } from "../../../app/counts";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { ofInbox } from "../use";

export default function CrmCount() {
  const { isKnown, may } = useRights();
  const isOn = isKnown && may("CommContacts");
  const answer = useApi("countCommInbox", {}, { isOn, old: ofInbox });
  useCount("crm", isOn ? answer.data?.data.Contacts : null);
  return null;
}
