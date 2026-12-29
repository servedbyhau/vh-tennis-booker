import { useTranslation } from "react-i18next";
import type { CustomerAccount } from "../../api/types";
import { Icon } from "../../components/Icon";
import { useFormat } from "../../useFormat";
import styles from "./LoginRefused.module.css";

interface LoginRefusedProps {
  account: CustomerAccount;
  /** A red key alone, its words only on hover and for a screen reader, as on a quota card. */
  compact?: boolean;
}

/**
 * The app refused the account's saved login as a wrong password: Court Booker does not type it
 * in again until it is saved again, so the user must act. A red pill, when and what to do on
 * hover and for a screen reader.
 */
export function LoginRefused({ account, compact = false }: LoginRefusedProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const refused = account.login_refused_at ?? null;
  if (refused === null) {
    return null;
  }
  const hint = t("pages.quota.refusedHint", {
    time: f.time(refused),
    day: f.date(refused, "short"),
  });
  if (compact) {
    return (
      <span className={styles.key} title={hint}>
        <Icon name="key" />
        <span className="visually-hidden">
          {t("pages.quota.refused")}. {hint}
        </span>
      </span>
    );
  }
  return (
    <span className={styles.refused} title={hint}>
      <Icon name="warn" />
      {t("pages.quota.refused")}
      <span className="visually-hidden">{hint}</span>
    </span>
  );
}
