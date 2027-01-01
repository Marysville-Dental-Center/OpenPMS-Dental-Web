// SPDX-License-Identifier: AGPL-3.0-or-later
// Display Fields: the lists at the left (FormDisplayFieldCategories.cs), the columns of one at the right.
import { useAddress } from "../../../app/address";
import { Empty } from "../../../ui/States";
import { Columns } from "../display-fields/Columns";
import { OrthoFields } from "../display-fields/OrthoFields";
import { categories } from "../display-fields/rules";
import styles from "../Setup.module.css";
import { Back, Entries, SetupFrame } from "../SetupFrame";

const addressOf = (category: string) => `/setup/display-fields?view=${category}`;

export default function DisplayFields() {
  const [{ view = "PatientSelect" }] = useAddress();
  const category = categories.find(({ value }) => value === view);
  const side = (
    <nav aria-label="Display Fields" className={styles.side}>
      <Back />
      <h2>Select a category</h2>
      <Entries
        entries={categories.map(({ value, text }) => ({ name: text, address: addressOf(value) }))}
        now={addressOf(view)}
      />
    </nav>
  );
  return (
    <SetupFrame side={side}>
      {!category ? (
        <Empty title="There is no such category" />
      ) : category.value === "OrthoChart" ? (
        <OrthoFields />
      ) : (
        <Columns key={category.value} category={category.value} title={category.text} />
      )}
    </SetupFrame>
  );
}
