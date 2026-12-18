import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import type { CustomerAccount } from "../../api/types";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { useMachines } from "../../machines";
import { machineName } from "../home/ticketText";
import styles from "./RemoveQuestion.module.css";

interface RemoveQuestionProps {
  /** What is removed, such as "Xóa Anh An?". */
  title: string;
  /** The accounts lost with their passwords; more than the one named are listed. */
  accounts: readonly CustomerAccount[];
  /** Whether the title names the account lost, which is then not listed again. */
  named?: boolean;
  pending: boolean;
  error: unknown;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * Ask over the page before a removal, which cannot be taken back: what is lost, and which machines
 * are left without an account. Keeping it is the choice in focus, and Escape keeps it too; a press
 * beside it does nothing.
 */
export function RemoveQuestion(props: RemoveQuestionProps) {
  const { title, accounts, named = false, pending, error, onRemove, onClose } = props;
  const { t } = useTranslation();
  const machines = useMachines();
  const used = accounts.flatMap(({ device }) =>
    device === null ? [] : machineName(t, machines, device),
  );
  return (
    <Dialog
      role="alertdialog"
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button autoFocus onPress={onClose}>
            {t("pages.customers.keep")}
          </Button>
          <Button variant="danger" isDisabled={pending} onPress={onRemove}>
            <Icon name="remove" />
            {t("pages.customers.remove")}
          </Button>
        </>
      }
    >
      <div className={styles.lost}>
        {!named && accounts.length > 0 && (
          <>
            <p>{t("pages.customers.lostAccounts", { count: accounts.length })}</p>
            <ul className={styles.accounts}>
              {accounts.map((account) => (
                <li key={account.id}>
                  <span className={styles.phone}>
                    {account.phone ?? t("pages.customers.noLogin")}
                  </span>
                  {account.label !== "" && ` · ${account.label}`}
                </li>
              ))}
            </ul>
          </>
        )}
        <p>
          {t(accounts.length > 0 ? "pages.customers.lostPasswords" : "pages.customers.lostFacts")}
        </p>
        {used.length > 0 && (
          <p className={styles.used}>{t("pages.customers.inUse", { machines: used.join(", ") })}</p>
        )}
        {error !== null && (
          <p role="alert" className={styles.error}>
            {errorMessage(t, error)}
          </p>
        )}
      </div>
    </Dialog>
  );
}
