// SPDX-License-Identifier: AGPL-3.0-or-later
// CRM: who called, wrote or left a message and still waits; all contacts by their status; calls, voicemail and the sync. docs/pages/crm.md.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { useIsZoned } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Loading, Locked } from "../../../ui/States";
import { Tabs } from "../../../ui/Tabs";
import { AddNumberPanel } from "../AddNumberPanel";
import { Calls, Voicemails } from "../Calls";
import { ContactPage } from "../ContactPage";
import { Contacts } from "../Contacts";
import styles from "../Crm.module.css";
import { tabs as contactTabs } from "../contact-lists";
import { Inbox } from "../Inbox";

import { PlayerProvider } from "../Player";

import { Trouble } from "../parts";

import { Sync } from "../Sync";
import { ofInbox } from "../use";

const others = { calls: Calls, voicemail: Voicemails, sync: Sync } as const;

export default function Crm() {
  return (
    <PlayerProvider>
      <Pages />
    </PlayerProvider>
  );
}

function Pages() {
  const [{ tab, contact, for: what }, setAddress] = useAddress();
  const router = useRouter();
  const { isKnown, may, missing } = useRights();
  const { open, close } = useSidePanel();
  const mayRead = isKnown && may("CommContacts");
  const count = useApi("countCommInbox", {}, { isOn: mayRead, old: ofInbox }).data?.data.Contacts;
  const [search, setSearch] = useState("");
  // Every time here is the practice's, in what is shown and in what is asked. Until its zone is known there is none.
  const isZoned = useIsZoned();
  const zone = useApi("getCapabilities", {});

  if (!mayRead)
    return (
      <div className={styles.page}>
        <PageHead title="CRM" />
        {isKnown ? <Locked {...missing("CommContacts")} /> : <Loading />}
      </div>
    );
  if (!isZoned)
    return (
      <div className={styles.page}>
        <PageHead title="CRM" />
        {zone.error ? <Trouble error={zone.error} onRetry={() => void zone.refetch()} /> : <Loading />}
      </div>
    );
  const ContactNum = /^\d+$/.test(contact ?? "") ? Number(contact) : undefined;
  if (ContactNum !== undefined)
    return <ContactPage key={ContactNum} ContactNum={ContactNum} isForText={what === "text"} />;
  const Other = tab && Object.hasOwn(others, tab) ? others[tab as keyof typeof others] : undefined;
  const ofContacts = contactTabs.find(({ id }) => id === tab);
  const addressOf = (id?: string) => (id ? `/crm?tab=${id}` : "/crm");
  const now = Other || ofContacts ? addressOf(tab) : addressOf();
  return (
    <div className={styles.page}>
      <PageHead
        title="CRM"
        actions={
          <Button icon="add" onPress={() => void open(<AddNumberPanel onClose={close} />)}>
            Add a number
          </Button>
        }
      />
      <Tabs
        label="CRM"
        now={now}
        onGo={(address) => router.history.push(address)}
        tabs={[
          { text: count ? `Inbox ${count}` : "Inbox", address: addressOf() },
          ...contactTabs.map(({ id, text }) => ({ text, address: addressOf(id) })),
          { text: "Calls", address: addressOf("calls") },
          { text: "Voicemail", address: addressOf("voicemail") },
          { text: "Sync", address: addressOf("sync") },
        ]}
      />
      {Other ? (
        <Other key={tab} />
      ) : ofContacts ? (
        <Contacts
          key={tab}
          tab={ofContacts.id}
          search={search}
          onSearch={(next) => {
            setSearch(next);
            setAddress({ page: undefined }, { replace: true });
          }}
          onSearchAll={() => router.history.push(addressOf("All"))}
        />
      ) : (
        <Inbox />
      )}
    </div>
  );
}
