import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useLinkZalo, useTestZalo, useUnlinkZalo } from "../../api/mutations";
import { useZalo } from "../../api/queries";
import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { SetupRow } from "../home/SetupRow";
import rowStyles from "../home/SetupRow.module.css";
import styles from "./StepBody.module.css";
import zaloStyles from "./ZaloBody.module.css";

/**
 * The Setup's Zalo step: how to make a bot and link it from its token, then whom it sends to,
 * a test message and unlinking (after a question). Sending is switched on and off in the
 * Settings. It shows once the backend is read.
 */
export function ZaloBody() {
  const zalo = useZalo();
  const state = zalo.data;
  if (state === undefined) {
    return null;
  }
  return (
    <div className={styles.card}>
      {state.linked ? <ZaloLinked name={state.name ?? ""} /> : <ZaloLink />}
    </div>
  );
}

/** The linked bot: whom it sends to, a test message and unlinking. */
function ZaloLinked({ name }: { name: string }) {
  const { t } = useTranslation();
  const test = useTestZalo();
  const unlink = useUnlinkZalo();
  const [asked, setAsked] = useState(false);
  const failed = test.error ?? unlink.error;
  let hint: string | undefined = test.isSuccess ? t("pages.setupPage.zalo.sent") : undefined;
  if (asked) {
    hint = t("pages.setupPage.zalo.ask");
  }
  return (
    <SetupRow
      icon="check"
      tone="ok"
      title={t("pages.setupPage.zalo.to", { name })}
      hint={hint}
      problem={failed === null || asked ? null : errorMessage(t, failed)}
    >
      {asked ? (
        <span className={rowStyles.buttons}>
          <Button
            variant="primary"
            className={rowStyles.small}
            onClick={() => {
              setAsked(false);
              unlink.mutate();
            }}
          >
            {t("pages.setupPage.zalo.yes")}
          </Button>
          <Button className={rowStyles.small} onClick={() => setAsked(false)}>
            {t("pages.setupPage.zalo.no")}
          </Button>
        </span>
      ) : (
        <>
          <IconButton
            icon="send"
            label={t("pages.setupPage.zalo.test")}
            disabled={test.isPending}
            onClick={() => test.mutate()}
          />
          <IconButton
            icon="remove"
            label={t("pages.setupPage.zalo.unlink")}
            disabled={unlink.isPending}
            onClick={() => setAsked(true)}
          />
        </>
      )}
    </SetupRow>
  );
}

/** How to make a bot and write to it, then its token pasted; the backend finds the chat. */
function ZaloLink() {
  const { t } = useTranslation();
  const link = useLinkZalo();
  const [token, setToken] = useState("");
  const ready = token.trim().length >= 8 && !link.isPending;
  return (
    <form
      className={zaloStyles.form}
      aria-label={t("pages.setupPage.zalo.title")}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) {
          link.mutate(token.trim());
        }
      }}
    >
      <ol className={zaloStyles.steps}>
        <li>{t("pages.setupPage.zalo.step1")}</li>
        <li>{t("pages.setupPage.zalo.step2")}</li>
        <li>{t("pages.setupPage.zalo.step3")}</li>
      </ol>
      <label className={zaloStyles.field}>
        <span className={zaloStyles.label}>{t("pages.setupPage.zalo.token")}</span>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      {link.isError && (
        <span role="alert" className={rowStyles.problem}>
          {errorMessage(t, link.error)}
        </span>
      )}
      <span className={rowStyles.buttons}>
        <Button type="submit" variant="primary" className={rowStyles.small} disabled={!ready}>
          {t(link.isPending ? "pages.setupPage.zalo.linking" : "pages.setupPage.zalo.link")}
        </Button>
      </span>
    </form>
  );
}
