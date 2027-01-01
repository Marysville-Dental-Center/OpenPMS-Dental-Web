// SPDX-License-Identifier: AGPL-3.0-or-later
// The sign-ins of the statement service once more (FormEbillSetup.AskSignIns): what is stored for one server isn't sent to another by itself.
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "../../../api/client";
import type { ListRows } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Fields, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import type { Ebill } from "./ebill";

/** As `savePreferences` takes them with the new address (docs of the API's service: statements). */
export interface SignIn {
  EbillNum: number;
  UserName: string;
  Password: string;
}

/** Nothing when somebody gives it up. */
export function useTypeSignIns(): (clinics: readonly ListRows["Clinics"][]) => Promise<readonly SignIn[] | null> {
  const { open, close } = useSidePanel();
  return useCallback(
    async (clinics) => {
      const { data } = await ask("listEbills", { Query: { Limit: 1000 } });
      const kept = (data.Items as readonly Ebill[]).filter(({ HasCredentials }) => HasCredentials);
      const names = new Map(clinics.map(({ ClinicNum, Abbr }) => [ClinicNum, Abbr]));
      const accounts = kept.map(({ EbillNum, ClinicNum }) => ({
        key: EbillNum,
        name: ClinicNum ? (names.get(ClinicNum) ?? `Clinic ${ClinicNum}`) : "The practice",
      }));
      return new Promise((done) => {
        void open(<SignInsPanel accounts={accounts} onDone={done} onClose={close} />, {
          name: "sign-ins again",
          keepsPage: true,
        }).then((isOpen) => isOpen || done(null));
      });
    },
    [open, close],
  );
}

function SignInsPanel({
  accounts,
  onDone,
  onClose,
}: {
  accounts: readonly { key: number; name: string }[];
  onDone: (typed: readonly SignIn[] | null) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState<Readonly<Record<number, Omit<SignIn, "EbillNum">>>>({});
  const [fault, setFault] = useState<string | null>(null);
  const answer = useRef(onDone);
  // However it is closed, the save that waits gets its answer.
  useEffect(() => () => answer.current(null), []);
  const of = (key: number) => typed[key] ?? { UserName: "", Password: "" };
  const put = (key: number, change: Partial<SignIn>) => {
    setTyped({ ...typed, [key]: { ...of(key), ...change } });
    setFault(null);
  };
  const store = () => {
    if (accounts.some(({ key }) => !of(key).UserName.trim() || !of(key).Password))
      return setFault("Each needs the user name and the password.");
    onDone(accounts.map(({ key }) => ({ EbillNum: key, ...of(key) })));
    onClose();
  };
  return (
    <Panel
      title="Type the sign-in again"
      onClose={onClose}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button kind="primary" onPress={store}>
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <p>
        The address of the statement service is changed. The stored sign-in is not sent to another server by itself. It
        may be the same one.
      </p>
      {accounts.map(({ key, name }) => (
        <section key={key} aria-label={name}>
          {accounts.length > 1 && <h3>{name}</h3>}
          <Fields>
            <TextField label="User Name" value={of(key).UserName} onChange={(UserName) => put(key, { UserName })} />
            <TextField
              label="Password"
              type="password"
              value={of(key).Password}
              onChange={(Password) => put(key, { Password })}
            />
          </Fields>
        </section>
      ))}
    </Panel>
  );
}
