import { useTranslation } from "react-i18next";
import type { CustomerAccount } from "../../api/types";
import { Icon } from "../../components/Icon";
import { useFormat } from "../../useFormat";
import styles from "./LoginRefused.module.css";

/**
 * The app refused the account's saved login as a wrong password: Court Booker does not type it
 * in again until it is saved again, so the user must act. A red pill, when and what to do on
 * hover and for a screen reader.
 */
export function LoginRefused({ account }: { account: CustomerAccount }) {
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
  return (
    <span className={styles.refused} title={hint}>
      <Icon name="warn" />
      {t("pages.quota.refused")}
      <span className="visually-hidden">{hint}</span>
    </span>
  );
}
