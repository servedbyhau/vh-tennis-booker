import { useTranslation } from "react-i18next";
import { useOverview } from "../api/queries";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { LinkButton } from "../components/LinkButton";
import { PageHeader } from "../components/PageHeader";
import { StatusBadge } from "../components/StatusBadge";
import { UpdateButton } from "../components/UpdateButton";
import { paths } from "../paths";
import { STEPS } from "../setupSteps";
import { useSetupSteps } from "../useSetupSteps";
import { DailyRow, DiscordNotifyRow, NotifyRow, ZaloNotifyRow } from "./home/SetupSwitches";
import styles from "./SettingsPage.module.css";

/** The steps a new PC takes once, each done or not, each a link to its page. */
function SetupSteps() {
  const { t } = useTranslation();
  const { done, read } = useSetupSteps();
  const count = STEPS.filter((step) => done[step]).length;
  return (
    <section aria-labelledby="steps-title" className={styles.card}>
      <div className={styles.head}>
        <h2 id="steps-title" className={styles.title}>
          {t("pages.settings.setupTitle")}
        </h2>
        {read && (
          <span className={styles.count}>
            {t("pages.setupPage.progress", { done: count, total: STEPS.length })}
          </span>
        )}
      </div>
      <p className={styles.hint}>{t("pages.settings.setupHint")}</p>
      <ul className={styles.steps}>
        {STEPS.map((step) => (
          <li key={step} className={styles.step}>
            <LinkButton to={`${paths.setup}?step=${step}`} variant="quiet" size="small">
              {t(`pages.setupPage.${step}.title`)}
            </LinkButton>
            {read && (
              <StatusBadge tone={done[step] ? "success" : "neutral"}>
                {t(done[step] ? "pages.settings.done" : "pages.settings.notDone")}
              </StatusBadge>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What holds for the whole PC and is set once in a while: the daily booking, the notifications,
 * the setup steps, the language, and the version installed with its update.
 */
export function SettingsPage() {
  const { t } = useTranslation();
  const overview = useOverview();
  const data = overview.data;
  return (
    <div className={styles.page}>
      <PageHeader title={t("pages.settings.title")} description={t("pages.settings.description")} />
      <div className={styles.columns}>
        <div className={styles.column}>
          <section aria-labelledby="daily-title" className={styles.card}>
            <h2 id="daily-title" className={styles.title}>
              {t("pages.settings.dailyTitle")}
            </h2>
            {data !== undefined && (
              <>
                <p className={styles.hint}>
                  {t("pages.settings.dailyHint", {
                    wake: data.schedule.wake_at,
                    start: data.schedule.start_at,
                  })}
                </p>
                <div className={styles.rows}>
                  <DailyRow schedule={data.schedule} running={data.running !== null} />
                </div>
              </>
            )}
          </section>
          <section aria-labelledby="notify-title" className={styles.card}>
            <h2 id="notify-title" className={styles.title}>
              {t("pages.settings.notifyTitle")}
            </h2>
            <p className={styles.hint}>{t("pages.settings.notifyHint")}</p>
            <div className={styles.rows}>
              <NotifyRow />
              <ZaloNotifyRow />
              <DiscordNotifyRow />
            </div>
          </section>
        </div>
        <div className={styles.column}>
          <SetupSteps />
          <section aria-labelledby="language-title" className={styles.card}>
            <h2 id="language-title" className={styles.title}>
              {t("language.label")}
            </h2>
            <LanguageSwitch />
          </section>
          <section aria-labelledby="version-title" className={styles.card}>
            <h2 id="version-title" className={styles.title}>
              {t("pages.settings.versionTitle")}
            </h2>
            {data !== undefined && (
              <p className={styles.version}>
                {t("pages.settings.installed", { version: data.version })}
              </p>
            )}
            <div className={styles.update}>
              <UpdateButton />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
