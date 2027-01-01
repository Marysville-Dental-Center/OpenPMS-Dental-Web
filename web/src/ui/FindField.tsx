// SPDX-License-Identifier: AGPL-3.0-or-later
// A field for one of very many, who aren't all here: one types, somebody else searches, and what was found opens below. It looks and works as
// PickField does.
import { Box, type Choice, type PickFieldProps, type Search, Way } from "./PickField";

export interface FindFieldProps<T extends string | number>
  extends Omit<PickFieldProps<T>, "choices" | "me" | "showHidden" | "onChange"> {
  /** The chosen one in words, as it isn't always among what was found. */
  text: string;
  found: readonly Choice<T>[];
  search: Search;
  onChange: (value: T | null) => void;
}

export function FindField<T extends string | number>(props: FindFieldProps<T>) {
  const { value, text, found, search, onChange, none = "", canBeNone, readOnly = false } = props;
  return (
    <Box
      {...props}
      readOnly={readOnly}
      choices={found}
      search={search}
      isOn={(choice) => choice.value === value}
      shown={value === null ? none || " " : text}
      onPick={(choice, close) => {
        close();
        onChange(choice.value);
      }}
      foot={
        canBeNone
          ? (close) => (
              <Way
                onPress={() => {
                  close();
                  onChange(null);
                }}
              >
                None
              </Way>
            )
          : undefined
      }
    />
  );
}
