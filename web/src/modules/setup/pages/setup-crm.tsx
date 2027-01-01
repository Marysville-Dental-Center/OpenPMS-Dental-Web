// SPDX-License-Identifier: AGPL-3.0-or-later
// CRM Setup (FrmCrmSettings.xaml.cs): what the server keeps for the inbox, the texts and the emails. docs/pages/setup-crm.md.

import { SetupFrame } from "../SetupFrame";
import { PartSettings } from "../server-settings/PartSettings";

export default function SetupCrmPage() {
  return (
    <SetupFrame>
      <PartSettings Part="Comm" title="CRM Setup" where="Setup > CRM" />
    </SetupFrame>
  );
}
