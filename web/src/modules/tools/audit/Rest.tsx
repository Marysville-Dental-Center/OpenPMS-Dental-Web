// SPDX-License-Identifier: AGPL-3.0-or-later
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";

/** The first lines are there, and the later ones didn't come. */
export const Rest = ({ onRetry }: { onRetry: () => void }) => (
  <Bar kind="warning" actions={<Button onPress={onRetry}>Retry</Button>}>
    Older entries couldn't be read. Only the newest ones are here.
  </Bar>
);
