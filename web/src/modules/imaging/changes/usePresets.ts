// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own presets of Enhance. They are everybody's, so each change needs the permission for them.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError, ask } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isInDoubt, useSave } from "../../../app/saving";
import { type Look, type Preset, presetOf, presetsOf } from "./look";

/** The specification doesn't say when the list gets old. */
const old = { types: ["imageadjustpreset.*"] };
/** The most that the API gives at once, so that none is missing. */
const inputs = { Query: { IsHidden: false, Limit: 1000 } };
const MOST = 255;
const changed = new ApiError({ type: "", title: "", status: 412, code: "changed" }, null);

export function usePresets() {
  const client = useQueryClient();
  const tell = useTell();
  const own = useApi("listImageAdjustPresets", inputs, { old }).data?.data.Items ?? [];
  const { save: saveNew } = useSave("createImageAdjustPreset");
  const { save: saveChange } = useSave("updateImageAdjustPreset");
  const { save: saveGone } = useSave("deleteImageAdjustPreset");

  /** What was saved stands in the list only when it is read again. */
  const end = useCallback(
    (result: { ok: true } | { ok: false; error: unknown }): boolean => {
      void client.invalidateQueries({ queryKey: ["listImageAdjustPresets"] });
      if (result.ok) return true;
      const { title, text } = troubleOf(result.error);
      tell({ kind: "danger", text: `${isInDoubt(result.error) ? "" : "Not saved. "}${title}. ${text}`.trim() });
      return false;
    },
    [client, tell],
  );
  /** Somebody else may have changed it since the list was read; then nothing is saved. */
  const versionOf = useCallback(async (preset: Preset) => {
    try {
      const Path = { ImageAdjustPresetNum: preset.ImageAdjustPresetNum ?? 0 };
      const { data, etag } = await ask("getImageAdjustPreset", { Path });
      const isSame = (Object.keys(preset) as (keyof Preset)[]).every((name) => data[name] === preset[name]);
      return isSame ? { ok: true as const, Path, etag } : { ok: false as const, error: changed };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, []);
  const change = useCallback(
    async (preset: Preset, Body: Partial<Omit<Preset, "ImageAdjustPresetNum">>) => {
      const read = await versionOf(preset);
      return end(read.ok ? await saveChange({ Path: read.Path, Body }, read) : read);
    },
    [end, saveChange, versionOf],
  );

  return {
    presets: presetsOf(own),
    /** "Save as preset". It comes last. */
    add: useCallback(
      async (name: string, look: Look, fileName: string | undefined) =>
        end(await saveNew({ Body: { Description: name.trim(), ...presetOf(look, fileName) } })),
      [end, saveNew],
    ),
    rename: useCallback((preset: Preset, name: string) => change(preset, { Description: name.trim() }), [change]),
    /** "Update to the current settings". */
    update: useCallback(
      (preset: Preset, look: Look, fileName: string | undefined) => change(preset, presetOf(look, fileName)),
      [change],
    ),
    remove: useCallback(
      async (preset: Preset) => {
        const read = await versionOf(preset);
        return end(read.ok ? await saveGone({ Path: read.Path }, read) : read);
      },
      [end, saveGone, versionOf],
    ),
  };
}

export const whyNoName = (name: string): string | null =>
  name.trim() === "" ? "Please enter a name." : name.trim().length > MOST ? "This name is too long." : null;
export const deleteQuestion = (preset: Preset) => `Delete the preset ${preset.Description}?`;
