// SPDX-License-Identifier: AGPL-3.0-or-later
// A user for each of some providers. The server makes their names: the last name and the first letter of the first one.
import type { ListRows } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { CheckField } from "../../../ui/Field";
import { faultText, useListsAgain } from "../asking";
import { RecordPanel } from "../RecordPanel";

export function CreateUsers({
  providers,
  groups,
  onClose,
}: {
  providers: readonly ListRows["Providers"][];
  groups: readonly ListRows["UserGroups"][];
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("createProviderUsers");
  const again = useListsAgain();
  const tell = useTell();
  return (
    <RecordPanel<{ groups: readonly number[] }>
      title="Create Users"
      about={providers.map(({ Abbr }) => Abbr).join(", ")}
      first={{ groups: [] }}
      faultOf={(draft) => (draft.groups.length === 0 ? "Please select at least one User Group first." : null)}
      isSaving={isSaving}
      onClose={onClose}
      onSave={async (draft) => {
        const Items = providers.map(({ ProvNum }) => ({ ProvNum }));
        const saved = await save({ Body: { UserGroupNums: [...draft.groups], Items } });
        again("Userods", "UserGroupAttaches");
        if (!saved.ok) return faultText(saved.error);
        const names = saved.data.Items.map(({ UserName }) => UserName).join(", ");
        tell({ kind: "done", text: `New users: ${names}. Link them to their Windows accounts in Security.` });
        return null;
      }}
      fields={(draft) => [
        {
          kind: "own",
          label: "groups",
          show: (_, set) => (
            <fieldset>
              <legend>User Group(s)</legend>
              {groups.map(({ UserGroupNum, Description }) => (
                <CheckField
                  key={UserGroupNum}
                  label={Description}
                  checked={draft.groups.includes(UserGroupNum)}
                  onChange={(isOn) =>
                    set({
                      groups: isOn
                        ? [...draft.groups, UserGroupNum]
                        : draft.groups.filter((one) => one !== UserGroupNum),
                    })
                  }
                />
              ))}
            </fieldset>
          ),
        },
      ]}
    />
  );
}
