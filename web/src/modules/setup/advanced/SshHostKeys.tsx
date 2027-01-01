// SPDX-License-Identifier: AGPL-3.0-or-later
// SSH Host Keys (FormSshHostKeys.cs): by what the servers that files are sent to are known again.
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { Mark } from "../../../ui/Mark";
import { faultText } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import styles from "../Setup.module.css";
import { type Table, useTable } from "../table";
import { useWhole } from "../whole";
import { useMoment } from "./times";

type HostKey = Required<Schemas["SshHostKey"]>;
const table: Table<"SshHostKeyNum"> = {
  lists: [],
  key: "SshHostKeyNum",
  get: "getSshHostKey",
  // Keys come from connections; nobody types one.
  create: "acceptSshHostKey",
  update: "acceptSshHostKey",
  remove: "deleteSshHostKey",
};
const nameOf = ({ Host, Port }: HostKey) => (Port === 22 ? Host : `${Host}:${Port}`);
const keyText = (type: string, print: string) => `${type} SHA256:${print}`;

export function SshHostKeys() {
  const { rows, error, refetch } = useWhole("listSshHostKeys", {}, { types: ["sshhostkey.*"] });
  const { lists } = useLists("Userods");
  const { missing } = useRights();
  const accept = useSave("acceptSshHostKey");
  const { remove } = useTable<"SshHostKeyNum", HostKey>(table);
  const ask = useAsk();
  const tell = useTell();
  const moment = useMoment();
  const allowed = missing("SecurityAdmin");
  const take = async (row: HostKey) => {
    const text = [
      `Stored key (old): ${keyText(row.KeyType, row.FingerprintSha256)}.`,
      `Refused key (new): ${keyText(row.RefusedKeyType, row.RefusedFingerprintSha256)}.`,
      "Accept it only if the new fingerprint is the one the server's administrator gives you. Otherwise someone else may be answering for the server.",
    ].join(" ");
    if (!(await ask({ title: `Accept the new key of ${nameOf(row)}?`, text, yes: "Accept it", isDanger: true })))
      return;
    const { SshHostKeyNum, RefusedKeyType, RefusedFingerprintSha256 } = row;
    const sent = await accept.save({ Path: { SshHostKeyNum }, Body: { RefusedKeyType, RefusedFingerprintSha256 } });
    refetch();
    tell(
      sent.ok
        ? { kind: "done", text: `The new key of ${nameOf(row)} is stored.` }
        : { kind: "danger", text: faultText(sent.error) },
    );
  };
  const erase = async (row: HostKey) => {
    const text = "The next connection stores the key that the server shows then.";
    if (!(await ask({ title: `Remove the key of ${nameOf(row)}?`, text, yes: "Remove", isDanger: true }))) return;
    const fault = await remove(row);
    refetch();
    if (fault) tell({ kind: "danger", text: fault });
  };
  const storedText = ({ DateTStored, UserNum, IsAccepted }: HostKey) => {
    const user = UserNum ? (lists?.Userods.find((one) => one.UserNum === UserNum)?.UserName ?? "") : "a service";
    return `${moment(DateTStored)}${user && ` by ${user}`}, ${IsAccepted ? "accepted" : "first use"}`;
  };
  return (
    <ListPage
      title="SSH Host Keys"
      where="Setup > Advanced Setup"
      about="The key that each server showed when files were first sent to it. When it shows another one, the connection is refused until somebody accepts it."
      isReady={rows !== undefined}
      error={error}
      onRetry={refetch}
    >
      <EditList<HostKey>
        label="Host keys"
        rows={rows ?? []}
        rowKey={({ SshHostKeyNum }) => SshHostKeyNum}
        nameOf={nameOf}
        columns={[
          { id: "server", head: "Server", kind: "show", show: nameOf },
          { id: "type", head: "Key Type", kind: "show", isExtra: "wide", show: ({ KeyType }) => KeyType },
          {
            id: "print",
            head: "Fingerprint (SHA-256)",
            kind: "show",
            isExtra: true,
            show: ({ FingerprintSha256 }) => FingerprintSha256,
          },
          { id: "stored", head: "Stored", kind: "show", isExtra: "wide", show: storedText },
          {
            id: "refused",
            head: "Changed Key Refused",
            kind: "show",
            show: ({ RefusedFingerprintSha256, DateTRefused }) =>
              RefusedFingerprintSha256 && <Mark kind="danger">{moment(DateTRefused) || "Refused"}</Mark>,
          },
        ]}
        menu={(row) => [
          ...(row.RefusedFingerprintSha256
            ? [{ text: "Accept Changed Key", ...allowed, onSelect: () => void take(row) }]
            : []),
          { text: "Remove", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {rows?.length === 0 && <p className={styles.quiet}>No server is known yet.</p>}
    </ListPage>
  );
}
