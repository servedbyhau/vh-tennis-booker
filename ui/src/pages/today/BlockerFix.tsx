import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useSwitchSchedule } from "../../api/mutations";
import { useOverview } from "../../api/queries";
import type { BlockerFix as Fix } from "../../blockers";
import { Button } from "../../components/Button";
import { LinkButton } from "../../components/LinkButton";
import styles from "./BlockerFix.module.css";

/** The daily booking switched on from the Today page; it waits while a run goes on. */
function SwitchOn({ label }: { label: string }) {
  const { t } = useTranslation();
  const toggle = useSwitchSchedule();
  const running = useOverview().data?.running != null;
  return (
    <span className={styles.fix}>
      <Button
        variant="primary"
        size="small"
        isDisabled={running || toggle.isPending}
        onPress={() => toggle.mutate(true)}
      >
        {label}
      </Button>
      {toggle.isError && (
        <span role="alert" className={styles.problem}>
          {errorMessage(t, toggle.error)}
        </span>
      )}
    </span>
  );
}

/** The fix of a blocker, beside its words: a button that does it, or a link to where it is done. */
export function BlockerFix({ fix }: { fix: Fix }) {
  if ("switchOn" in fix) {
    return <SwitchOn label={fix.label} />;
  }
  return (
    <LinkButton to={fix.to} size="small">
      {fix.label}
    </LinkButton>
  );
}
