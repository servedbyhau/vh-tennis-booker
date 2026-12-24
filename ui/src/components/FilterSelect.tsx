import type { Key } from "react-aria-components";
import { Button, ListBox, ListBoxItem, Popover, Select, SelectValue } from "react-aria-components";
import { cn } from "../cn";
import { buttonVariants } from "./buttonVariants";
import { Icon } from "./Icon";

export interface FilterItem<T extends Key> {
  id: T;
  label: string;
  /** How many the choice keeps, beside its words. */
  count?: number;
}

interface FilterSelectProps<T extends Key> {
  /** What it filters, for screen readers: "Loại vé". */
  label: string;
  items: readonly FilterItem<T>[];
  /** The choice in force, one of `items`. */
  selected: T;
  onChange: (id: T) => void;
}

/** A choice's words and its count, as the button and the list show them. */
function Choice({ item }: { item: FilterItem<Key> }) {
  return (
    <>
      <span className="truncate">{item.label}</span>
      {item.count !== undefined && (
        <>
          {" "}
          <span className="ml-auto pl-3 text-muted tabular-nums">{item.count}</span>
        </>
      )}
    </>
  );
}

/**
 * A filter of a list as the dropdown of Windows and the WAI-ARIA select: a button showing the
 * choice in force, a press dropping down every choice under it, each with how many it keeps,
 * the one in force ticked. Arrow keys move through them, a letter jumps to one, Escape closes.
 * Nothing is saved: the list only shows less.
 */
export function FilterSelect<T extends Key>({
  label,
  items,
  selected,
  onChange,
}: FilterSelectProps<T>) {
  const current = items.find((item) => item.id === selected);
  return (
    <Select
      aria-label={label}
      value={selected}
      onChange={(id) => {
        const chosen = items.find((item) => item.id === id);
        if (chosen !== undefined) {
          onChange(chosen.id);
        }
      }}
    >
      <Button
        className={cn(
          buttonVariants({ variant: "secondary", size: "small" }),
          "max-w-64 pr-2 data-[open]:bg-tint",
        )}
      >
        <SelectValue className="flex min-w-0 items-center">
          {current !== undefined && <Choice item={current} />}
        </SelectValue>
        <Icon name="choose" />
      </Button>
      <Popover
        placement="bottom start"
        offset={4}
        className="max-h-80 min-w-(--trigger-width) overflow-auto rounded-card bg-paper p-1 shadow-dialog outline-none"
      >
        <ListBox items={items} className="flex flex-col outline-none">
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.label}
              className="flex h-9 cursor-pointer items-center gap-2 rounded-button px-3 text-sm whitespace-nowrap text-ink outline-none data-[focused]:bg-tint data-[selected]:font-semibold"
            >
              {({ isSelected }) => (
                <>
                  <span className="flex w-4 flex-none text-stamp">
                    {isSelected && <Icon name="check" />}
                  </span>
                  <Choice item={item} />
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </Select>
  );
}
