// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderHandle } from "./folder";

/** A folder in memory, as the browser gives one. `held`: files that another program holds, so that they can't be deleted. */
export function madeUpFolder(name = "Camera") {
  const files = new Map<string, File>();
  const held = new Set<string>();
  const now = { isGone: false, leave: "granted" as PermissionState };
  let clock = 1_000;
  const folder: FolderHandle = {
    kind: "directory",
    name,
    async *values() {
      if (now.isGone) throw new DOMException("gone", "NotFoundError");
      yield { kind: "directory", name: "Older" } as const;
      for (const [name] of [...files])
        yield {
          kind: "file",
          name,
          getFile: async () => {
            const file = files.get(name);
            if (!file) throw new DOMException("gone", "NotFoundError");
            return file;
          },
        } as const;
    },
    removeEntry: async (name) => {
      if (held.has(name)) throw new DOMException("held", "NoModificationAllowedError");
      files.delete(name);
    },
    queryPermission: async () => now.leave,
    requestPermission: async () => now.leave,
  };
  return {
    folder,
    files,
    held,
    now,
    put: (name: string, content: BlobPart = name) => {
      clock += 1_000;
      files.set(name, new File([content], name, { lastModified: clock }));
    },
  };
}
