import { useTranslation } from "react-i18next";
import { errorMessage } from "../api/errors";
import { Alert } from "./Alert";
import { Button } from "./Button";
import styles from "./States.module.css";

/** Say that data is on its way; screen readers hear it once. */
export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className={styles.quiet}>
      {t("common.loading")}
    </p>
  );
}

interface ErrorNoticeProps {
  error: unknown;
  /** Offers "Thử lại" when given. */
  onRetry?: () => void;
}

/** Say what went wrong in the current language, never a raw code, with a retry beside it. */
export function ErrorNotice({ error, onRetry }: ErrorNoticeProps) {
  const { t } = useTranslation();
  return (
    <Alert
      role="alert"
      tone="danger"
      title={errorMessage(t, error)}
      action={onRetry !== undefined && <Button onPress={onRetry}>{t("common.retry")}</Button>}
    />
  );
}
