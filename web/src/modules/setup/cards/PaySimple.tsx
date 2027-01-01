// SPDX-License-Identifier: AGPL-3.0-or-later
// What only PaySimple has (FormPaySimpleSetup): the check of its ACH payments now, and the subscriptions that send the practice's payment
// events somewhere. Both go by the settings that are saved.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useSave } from "../../../app/saving";
import { Bar, type BarKind } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { faultText } from "../asking";
import styles from "../Setup.module.css";

type Webhook = Operations["listPaySimpleWebhooks"]["Answer"]["Items"][number];

export function PaySimpleAccount({
  clinic,
  clinicName,
  isEnabled,
  hasAccount,
}: {
  clinic: number;
  clinicName: string;
  /** As it is saved. */
  isEnabled: boolean;
  /** A user name and a key are saved for this clinic, or for the practice. */
  hasAccount: boolean;
}) {
  const ask = useAsk();
  const check = useSave("checkPaySimpleAchPayments");
  const remove = useSave("deletePaySimpleWebhook");
  const [found, setFound] = useState<{ clinic: number; items: readonly Webhook[] } | null>(null);
  const [isReading, setReading] = useState(false);
  const [said, setSaid] = useState<{ kind: BarKind; text: string } | null>(null);
  const here = found?.clinic === clinic ? found.items : null;

  const look = async () => {
    setReading(true);
    try {
      const { data } = await read("listPaySimpleWebhooks", { Query: { ClinicNum: clinic } });
      setFound({ clinic, items: data.Items });
    } catch (error) {
      setFound(null);
      setSaid({ kind: "danger", text: faultText(error) });
    } finally {
      setReading(false);
    }
  };
  const checkNow = async () => {
    const text = "This asks for the status of every ACH payment that hasn't settled, and of recently settled ones.";
    if (!(await ask({ title: "Ask PaySimple now?", text, yes: "Check now" }))) return;
    const sent = await check.save({});
    setSaid(
      sent.ok
        ? { kind: "done", text: "The server checks them now. Workflow shows how it ended." }
        : { kind: "danger", text: faultText(sent.error) },
    );
  };
  const removeOne = async ({ Id, Url }: Webhook) => {
    const isSure = await ask({
      title: "Remove this webhook subscription?",
      text: `PaySimple will stop sending payment events to ${Url}.`,
      yes: "Remove",
      isDanger: true,
    });
    if (!isSure) return;
    const sent = await remove.save({ Body: { ClinicNum: clinic, Id } });
    setSaid(
      sent.ok
        ? { kind: "done", text: "The webhook subscription was removed." }
        : { kind: "danger", text: faultText(sent.error) },
    );
    await look();
  };
  return (
    <Card
      title={clinicName ? `PaySimple account of ${clinicName}` : "PaySimple account"}
      actions={
        <>
          <Button
            why={isEnabled ? undefined : "Enable PaySimple and save first."}
            busy={check.isSaving}
            onPress={() => void checkNow()}
          >
            Check ACH statuses now
          </Button>
          <Button
            why={hasAccount ? undefined : "Save a username and key for this clinic first."}
            busy={isReading}
            onPress={() => {
              setSaid(null);
              void look();
            }}
          >
            Webhook subscriptions
          </Button>
        </>
      }
    >
      {said && (
        <Bar kind={said.kind} onClose={() => setSaid(null)}>
          {said.text}
        </Bar>
      )}
      {!here ? (
        <p className={styles.quiet}>
          A webhook subscription sends the practice's payment events to an address. Look whether any still goes to
          somebody who shouldn't get them.
        </p>
      ) : here.length === 0 ? (
        <p role="status">This PaySimple account has no webhook subscriptions.</p>
      ) : (
        <table className={styles.list}>
          <caption className={styles.quiet}>Webhook subscriptions</caption>
          <thead>
            <tr>
              <th scope="col">URL</th>
              <th scope="col">Events</th>
              <th scope="col">Active</th>
              <th scope="col">Remove</th>
            </tr>
          </thead>
          <tbody>
            {here.map((one) => (
              <tr key={one.Id}>
                <td>{one.Url}</td>
                <td>{one.EventTypes.join(", ")}</td>
                <td>{one.IsActive ? "X" : ""}</td>
                <td>
                  <Button
                    busy={remove.isSaving}
                    aria={{ "aria-label": `Remove ${one.Url}` }}
                    onPress={() => void removeOne(one)}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
