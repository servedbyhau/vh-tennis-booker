import { Menu as AriaMenu, MenuItem, MenuTrigger, Popover, Separator } from "react-aria-components";
import { cn } from "../cn";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";

/** One thing the menu does: an action, or a file to save (`href` with `download`). */
export interface MenuAction {
  /** What it does, with a verb: "Lưu ảnh". */
  label: string;
  icon?: IconName;
  /** What cannot be undone: red, after a rule, last. */
  danger?: boolean;
  /** Shown but not to press for now, such as a cancel while another one runs. */
  isDisabled?: boolean;
  onAction?: () => void;
  /** Where the file is, saved rather than opened: `download` names it, or `true`. */
  href?: string;
  download?: string | boolean;
}

interface MenuProps {
  /** What the button opens, for screen readers and in its tooltip: "Việc khác". */
  label: string;
  actions: readonly MenuAction[];
}

function Item({ action }: { action: MenuAction }) {
  return (
    <MenuItem
      textValue={action.label}
      isDisabled={action.isDisabled}
      onAction={action.onAction}
      href={action.href}
      download={action.download}
      className={cn(
        "flex h-9 cursor-pointer items-center gap-2 rounded-button px-3 text-sm whitespace-nowrap text-ink no-underline outline-none",
        "data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[focused]:bg-tint",
        action.danger && "font-semibold text-danger-text data-[focused]:bg-danger-bg",
      )}
    >
      {action.icon !== undefined && <Icon name={action.icon} />}
      {action.label}
    </MenuItem>
  );
}

/**
 * A button of three dots that opens the few actions a thing has besides those on it: a list
 * under the button, the keys moving through it and Escape closing it, what cannot be undone
 * last after a rule. The words of each say what it does.
 */
export function Menu({ label, actions }: MenuProps) {
  const plain = actions.filter((action) => action.danger !== true);
  const danger = actions.filter((action) => action.danger === true);
  return (
    <MenuTrigger>
      <IconButton icon="more" label={label} />
      <Popover
        placement="bottom end"
        offset={4}
        className="min-w-48 rounded-card bg-paper p-1 shadow-dialog outline-none"
      >
        <AriaMenu aria-label={label} className="flex flex-col outline-none">
          {plain.map((action) => (
            <Item key={action.label} action={action} />
          ))}
          {plain.length > 0 && danger.length > 0 && (
            <Separator className="mx-2 my-1 h-px border-0 bg-hairline" />
          )}
          {danger.map((action) => (
            <Item key={action.label} action={action} />
          ))}
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  );
}
