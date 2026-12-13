import type { Key, Selection } from "react-aria-components";
import { Label, Tag, TagGroup, TagList } from "react-aria-components";
import styles from "./ChipGroup.module.css";

export interface ChipItem<T extends Key> {
  id: T;
  label: string;
}

interface ChipGroupProps<T extends Key> {
  /** What the chips filter: "Môn", "Tháng". Shown unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  items: readonly ChipItem<T>[];
  /** `single`: one at a time, always one; `multiple`: any number, none too. */
  selectionMode?: "single" | "multiple";
  selected: readonly T[];
  onChange: (selected: T[]) => void;
}

/**
 * Filters of a list, such as a month or a sport: nothing is saved, the list only shows less.
 * Arrow keys move between chips, Space or Enter picks one. The chosen ones look as every
 * chosen choice does: an ink edge, a tint and a tick.
 */
export function ChipGroup<T extends Key>({
  label,
  hideLabel = false,
  items,
  selectionMode = "single",
  selected,
  onChange,
}: ChipGroupProps<T>) {
  function change(keys: Selection) {
    const chosen = keys === "all" ? items : items.filter((item) => keys.has(item.id));
    onChange(chosen.map((item) => item.id));
  }

  return (
    <TagGroup
      selectionMode={selectionMode}
      disallowEmptySelection={selectionMode === "single"}
      selectedKeys={selected}
      onSelectionChange={change}
      className={styles.group}
      aria-label={hideLabel ? label : undefined}
    >
      {!hideLabel && <Label className={styles.label}>{label}</Label>}
      <TagList items={items} className={styles.list}>
        {(item) => (
          <Tag id={item.id} textValue={item.label} className={styles.chip}>
            {item.label}
          </Tag>
        )}
      </TagList>
    </TagGroup>
  );
}
