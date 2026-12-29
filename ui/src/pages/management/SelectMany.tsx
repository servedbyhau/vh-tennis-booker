import { useTranslation } from "react-i18next";
import { ToggleButton, Tooltip, TooltipTrigger } from "react-aria-components";
import { cn } from "../../cn";
import { buttonVariants } from "../../components/buttonVariants";
import { Icon } from "../../components/Icon";

interface SelectManyProps {
  /** Whether choosing goes on: the list's items are then chosen by pressing them. */
  isSelected: boolean;
  onChange: (on: boolean) => void;
  isDisabled?: boolean;
}

/**
 * "Chọn nhiều" on the bar over a list, as an icon with its words on hover: on, the list's items
 * can be chosen to do the same to several at once; off, they are let go. The Tickets and Quota
 * pages use it alike.
 */
export function SelectMany({ isSelected, onChange, isDisabled = false }: SelectManyProps) {
  const { t } = useTranslation();
  return (
    <TooltipTrigger delay={400} closeDelay={0}>
      <ToggleButton
        aria-label={t("common.selectMany")}
        isSelected={isSelected}
        isDisabled={isDisabled}
        onChange={onChange}
        className={cn(
          buttonVariants({ variant: "quiet", size: "small" }),
          "w-9 px-0 selected:bg-highlight-soft selected:text-info-text",
        )}
      >
        <Icon name="tasks" />
      </ToggleButton>
      <Tooltip
        offset={6}
        className="rounded-control bg-ink px-2 py-1 text-xs font-medium text-on-ink shadow-md"
      >
        {t("common.selectMany")}
      </Tooltip>
    </TooltipTrigger>
  );
}
