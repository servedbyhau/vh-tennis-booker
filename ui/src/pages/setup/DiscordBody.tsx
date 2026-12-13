import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useLinkDiscord, useTestDiscord, useUnlinkDiscord } from "../../api/mutations";
import { useDiscord } from "../../api/queries";
import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { SetupRow } from "../home/SetupRow";
import rowStyles from "../home/SetupRow.module.css";
import styles from "./StepBody.module.css";
import formStyles from "./ZaloBody.module.css";

/**
 * The Setup's Discord step: how to make a webhook and link it from its address, then which
 * webhook it posts through, a test message and unlinking (after a question). Sending is switched
 * on and off in the Settings. It shows once the backend is read.
 */
export function DiscordBody() {
  const discord = useDiscord();
  const state = discord.data;
  if (state === undefined) {
    return null;
  }
  return (
    <div className={styles.card}>
      {state.linked ? <DiscordLinked name={state.name ?? ""} /> : <DiscordLink />}
    </div>
  );
}

/** The linked webhook: its name, a test message and unlinking. */
function DiscordLinked({ name }: { name: string }) {
  const { t } = useTranslation();
  const test = useTestDiscord();
  const unlink = useUnlinkDiscord();
  const [asked, setAsked] = useState(false);
  const failed = test.error ?? unlink.error;
  let hint: string | undefined = test.isSuccess ? t("pages.setupPage.discord.sent") : undefined;
  if (asked) {
    hint = t("pages.setupPage.discord.ask");
  }
  return (
    <SetupRow
      icon="check"
      tone="ok"
      title={t("pages.setupPage.discord.to", { name })}
      hint={hint}
      problem={failed === null || asked ? null : errorMessage(t, failed)}
    >
      {asked ? (
        <span className={rowStyles.buttons}>
          <Button
            variant="danger"
            size="small"
            onPress={() => {
              setAsked(false);
              unlink.mutate();
            }}
          >
            {t("pages.setupPage.discord.yes")}
          </Button>
          <Button size="small" onPress={() => setAsked(false)}>
            {t("pages.setupPage.discord.no")}
          </Button>
        </span>
      ) : (
        <>
          <IconButton
            icon="send"
            label={t("pages.setupPage.discord.test")}
            isDisabled={test.isPending}
            onPress={() => test.mutate()}
          />
          <IconButton
            icon="remove"
            label={t("pages.setupPage.discord.unlink")}
            isDisabled={unlink.isPending}
            onPress={() => setAsked(true)}
          />
        </>
      )}
    </SetupRow>
  );
}

/** How to make a webhook in a channel, then its address pasted; the backend posts through it. */
function DiscordLink() {
  const { t } = useTranslation();
  const link = useLinkDiscord();
  const [url, setUrl] = useState("");
  const ready = url.trim().length >= 8 && !link.isPending;
  return (
    <form
      className={formStyles.form}
      aria-label={t("pages.setupPage.discord.title")}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) {
          link.mutate(url.trim());
        }
      }}
    >
      <ol className={formStyles.steps}>
        <li>{t("pages.setupPage.discord.step1")}</li>
        <li>{t("pages.setupPage.discord.step2")}</li>
        <li>{t("pages.setupPage.discord.step3")}</li>
      </ol>
      <label className={formStyles.field}>
        <span className={formStyles.label}>{t("pages.setupPage.discord.url")}</span>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
      </label>
      {link.isError && (
        <span role="alert" className={rowStyles.problem}>
          {errorMessage(t, link.error)}
        </span>
      )}
      <span className={rowStyles.buttons}>
        <Button type="submit" variant="primary" size="small" isDisabled={!ready}>
          {t(link.isPending ? "pages.setupPage.discord.linking" : "pages.setupPage.discord.link")}
        </Button>
      </span>
    </form>
  );
}
