// SPDX-License-Identifier: AGPL-3.0-or-later
// Card Processors. docs/pages/setup-cards.md.
import { Cards } from "../cards/Cards";
import { SetupFrame } from "../SetupFrame";

export default function SetupCardsPage() {
  return (
    <SetupFrame>
      <Cards />
    </SetupFrame>
  );
}
