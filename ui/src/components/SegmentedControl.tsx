import type { Key } from "react-aria-components";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { Icon, type IconName } from "./Icon";

export interface Segment<T extends Key> {
  id: T;
  label: string;
  icon?: IconName;
}

interface SegmentedControlProps<T extends Key> {
  /** What is chosen, named for screen readers: "Cách xem". */
  label: string;
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  isDisabled?: boolean;
}

/**
 * One of a few ways to show the same thing, side by side in one frame, such as "Danh sách" or
 * "Tuần", or the language: one is always chosen. Not for filters (ChipGroup) nor for parts of
 * a screen (Tabs).
 */
export function SegmentedControl<T extends Key>({
  label,
  segments,
  value,
  onChange,
  isDisabled,
}: SegmentedControlProps<T>) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [first] = [...keys];
        const chosen = segments.find((segment) => segment.id === first);
        if (chosen !== undefined && chosen.id !== value) {
          onChange(chosen.id);
        }
      }}
      isDisabled={isDisabled}
      // One frame with the choices inside, so it never reads as a row of filter chips.
      className="inline-flex self-start rounded-button bg-tint p-0.5"
    >
      {segments.map((segment) => (
        <ToggleButton
          key={segment.id}
          id={segment.id}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[6px] border-0 bg-transparent px-3 text-sm font-medium whitespace-nowrap text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 selected:bg-paper selected:text-ink selected:shadow-xs"
        >
          {segment.icon !== undefined && <Icon name={segment.icon} />}
          {segment.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
