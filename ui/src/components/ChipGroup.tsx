import type { Key, Selection } from "react-aria-components";
import { Label, Tag, TagGroup, TagList } from "react-aria-components";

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
 * chosen choice does: a blue edge, a blue tint and a tick.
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
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
      aria-label={hideLabel ? label : undefined}
    >
      {!hideLabel && <Label className="text-sm font-medium text-muted">{label}</Label>}
      <TagList items={items} className="flex flex-wrap gap-2">
        {(item) => (
          // Smaller than the booking's choices: a list is picked here, nothing is saved.
          <Tag
            id={item.id}
            textValue={item.label}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-pill border border-line bg-field px-3 text-sm font-medium whitespace-nowrap text-ink hover:border-faint selected:border-stamp selected:bg-highlight-soft selected:text-info-text selected:before:font-semibold selected:before:content-['✓']"
          >
            {item.label}
          </Tag>
        )}
      </TagList>
    </TagGroup>
  );
}
