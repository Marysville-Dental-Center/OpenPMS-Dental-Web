// SPDX-License-Identifier: AGPL-3.0-or-later
// The screening groups, and one of them: /public-health?group=12. A new one is ?group=new.
import { useAddress } from "../../../app/address";
import { GroupPage } from "../GroupPage";
import { GroupsPage } from "../GroupsPage";

export default function PublicHealth() {
  const [{ group }] = useAddress();
  if (group === "new") return <GroupPage key="new" ScreenGroupNum={null} />;
  return group && /^\d+$/.test(group) ? <GroupPage key={group} ScreenGroupNum={Number(group)} /> : <GroupsPage />;
}
