// SPDX-License-Identifier: AGPL-3.0-or-later
// Certification Setup: the certifications of a category, in the order wanted (FormCertificationSetup, FormCertificationEdit).
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useForm, wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Loading, Nothing, Unread } from "../../../ui/States";
import styles from "./Certifications.module.css";
import { type Category, type Cert, ofCategory, placesAfter } from "./certifications";

const ofCerts = { old: { types: ["cert.*"] } };

export function SetupPanel({
  categories,
  onDone,
  onClose,
}: {
  categories: readonly Category[];
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const tell = useTell();
  const [category, setCategory] = useState(categories[0]?.DefNum ?? 0);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const answer = useApi("listCerts", { Query: { Limit: 1000 } }, ofCerts);
  const { save: reorder, isSaving } = useSave("reorderCerts");
  const certs = ofCategory(answer.data?.data.Items ?? [], category);
  const reread = async () => void (await Promise.all([answer.refetch(), onDone()]));
  const move = async (at: number, by: 1 | -1) => {
    const saved = await reorder({ Body: { Items: placesAfter(certs, at, by) } });
    await reread();
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
  };
  return (
    <Panel title="Certification Setup" onClose={onClose}>
      <div className={styles.stack}>
        <PickField
          label="Category"
          value={category || null}
          choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
          onChange={(next) => {
            setCategory(next ?? 0);
            setEditing(null);
          }}
        />
        {answer.error && !answer.data && (
          <Unread onRetry={() => void answer.refetch()}>{troubleOf(answer.error).text}</Unread>
        )}
        {!answer.data && !answer.error && <Loading />}
        {certs.map((cert, at) =>
          editing === cert.CertNum ? (
            <Stored
              key={cert.CertNum}
              CertNum={cert.CertNum}
              categories={categories}
              onDone={reread}
              onClose={() => setEditing(null)}
            />
          ) : (
            <div key={cert.CertNum} className={styles.edit}>
              <Button
                icon="up"
                iconOnly
                busy={isSaving}
                why={at === 0 ? "It is the first one." : undefined}
                onPress={() => void move(at, -1)}
              >
                {`Move ${cert.Description} up`}
              </Button>
              <Button
                icon="down"
                iconOnly
                busy={isSaving}
                why={at === certs.length - 1 ? "It is the last one." : undefined}
                onPress={() => void move(at, 1)}
              >
                {`Move ${cert.Description} down`}
              </Button>
              <Button kind="link" onPress={() => setEditing(cert.CertNum ?? null)}>
                {cert.Description || "(no description)"}
              </Button>
              {cert.IsHidden && <Mark>Hidden</Mark>}
            </div>
          ),
        )}
        {answer.data && certs.length === 0 && <Nothing>This category has no certification yet.</Nothing>}
        {editing === "new" ? (
          <Edit
            stored={{ one: { CertCategoryNum: category }, etag: undefined }}
            categories={categories}
            readAgain={async () => undefined}
            onDone={reread}
            onClose={() => setEditing(null)}
          />
        ) : (
          <div>
            <Button
              icon="add"
              why={
                category ? undefined : "Certifications need a category: Setup, Definitions, Certification Categories."
              }
              onPress={() => setEditing("new")}
            >
              Add
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

interface Props {
  categories: readonly Category[];
  onDone: () => Promise<void>;
  onClose: () => void;
}
interface Read {
  one: Cert;
  etag: string | undefined;
}

function Stored({ CertNum = 0, ...rest }: Props & { CertNum: number | undefined }) {
  const answer = useApi("getCert", { Path: { CertNum } }, ofCerts);
  if (!answer.data)
    return answer.error ? (
      <Unread onRetry={() => void answer.refetch()}>{troubleOf(answer.error).text}</Unread>
    ) : (
      <Loading />
    );
  return (
    <Edit
      stored={{ one: answer.data.data, etag: answer.data.etag ?? undefined }}
      readAgain={async () => {
        const { data, error } = await answer.refetch();
        if (error) return error instanceof ApiError && error.status === 404 ? null : undefined;
        return data && { one: data.data, etag: data.etag ?? undefined };
      }}
      {...rest}
    />
  );
}

const fieldsOf = (one: Cert) => ({
  description: one.Description ?? "",
  page: one.WikiPageLink ?? "",
  category: one.CertCategoryNum ?? 0,
  isHidden: one.IsHidden ?? false,
});

function Edit({
  stored,
  categories,
  readAgain,
  onDone,
  onClose,
}: Props & { stored: Read; readAgain: () => Promise<Read | null | undefined> }) {
  const ask = useAsk();
  const tell = useTell();
  const { save: create } = useSave("createCert");
  const { save: update } = useSave("updateCert");
  const { save: remove } = useSave("deleteCert");
  const CertNum = stored.one.CertNum ?? null;
  const Path = { CertNum: CertNum ?? 0 };
  const inUse = useApi(
    "listCertEmployees",
    { Query: { CertNum: Path.CertNum, Limit: 1 } },
    {
      isOn: CertNum !== null,
      old: { types: ["certemployee.*"] },
    },
  );
  const form = useForm({
    stored: { fields: fieldsOf(stored.one), etag: stored.etag },
    isNew: CertNum === null,
    check: ({ description }) => ({ description: description.trim() ? null : "Description cannot be blank." }),
    send: ({ description, page, category, isHidden }, changes, etag) => {
      const Body = {
        Description: description.trim(),
        WikiPageLink: page,
        CertCategoryNum: category,
        IsHidden: isHidden,
      };
      if (CertNum === null) return create({ Body });
      return update(
        {
          Path,
          Body: {
            ...(changes.description !== undefined && { Description: Body.Description }),
            ...(changes.page !== undefined && { WikiPageLink: page }),
            ...(changes.category !== undefined && { CertCategoryNum: category }),
            ...(changes.isHidden !== undefined && { IsHidden: isHidden }),
          },
        },
        { etag, screens: [{ name: "getCert", inputs: { Path } }] },
      );
    },
    readAgain: async () => {
      const found = await readAgain();
      return found && { fields: fieldsOf(found.one), etag: found.etag };
    },
  });
  const { mine, take, faults } = form;
  const onDelete = async () => {
    const isSure = await ask({
      title: "Are you sure you want to delete this certification?",
      text: mine.description,
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true });
    await onDone();
    if (isDone) onClose();
  };
  const isUsed = (inUse.data?.data.Items.length ?? 0) > 0;
  return (
    <Section title={CertNum === null ? "New certification" : "Certification"}>
      <TextField
        label="Description"
        required
        maxLength={255}
        value={mine.description}
        fault={faults.description}
        onChange={take("description")}
      />
      <TextField label="Wiki Page" maxLength={255} value={mine.page} onChange={take("page")} />
      <PickField
        label="In the category"
        value={mine.category || null}
        choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
        onChange={(next) => form.set({ category: next ?? 0 })}
      />
      <CheckField label="Hidden" checked={mine.isHidden} onChange={take("isHidden")} />
      {form.trouble && <p role="alert">{form.trouble}</p>}
      <div className={styles.edit}>
        <Button
          kind="primary"
          busy={form.isSaving}
          onPress={async () => {
            const isDone = await form.save();
            await onDone();
            if (!isDone) return;
            tell({ kind: "done", text: "The certification is saved." });
            onClose();
          }}
        >
          Save
        </Button>
        <Button onPress={onClose}>Cancel</Button>
        {CertNum !== null && (
          <Button
            kind="danger"
            why={
              isUsed
                ? "Certification is still in use, remove Certification from all applicable employees first."
                : undefined
            }
            onPress={() => void onDelete()}
          >
            Delete
          </Button>
        )}
      </div>
    </Section>
  );
}
