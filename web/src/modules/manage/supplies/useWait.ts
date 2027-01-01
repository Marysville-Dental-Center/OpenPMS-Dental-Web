// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from "react";

/** What somebody types, once they have paused: so that not every letter is a question to the server. */
export function useWait<T>(value: T, milliseconds = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), milliseconds);
    return () => clearTimeout(timer);
  }, [value, milliseconds]);
  return settled;
}
