import type { Key } from "react-aria-components";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { Icon, type IconName } from "./Icon";
import styles from "./SegmentedControl.module.css";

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
      className={styles.group}
    >
      {segments.map((segment) => (
        <ToggleButton key={segment.id} id={segment.id} className={styles.segment}>
          {segment.icon !== undefined && <Icon name={segment.icon} />}
          {segment.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
