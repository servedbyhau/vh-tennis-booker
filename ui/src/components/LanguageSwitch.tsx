import { useTranslation } from "react-i18next";
import { useSaveNotificationLanguage } from "../api/mutations";
import { DEFAULT_LANGUAGE, type Language, LANGUAGES } from "../i18n";
import { SegmentedControl } from "./SegmentedControl";

/**
 * Switch the UI between Vietnamese and English, each named in itself; the language in use is
 * chosen. A switch the user makes also gives the Windows notification that language.
 */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const saveLanguage = useSaveNotificationLanguage();
  const current = LANGUAGES.find((known) => known === i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE;

  function choose(language: Language) {
    void i18n.changeLanguage(language);
    saveLanguage.mutate(language);
  }

  return (
    <SegmentedControl
      label={t("language.label")}
      segments={LANGUAGES.map((language) => ({
        id: language,
        label: t(`language.names.${language}`),
      }))}
      value={current}
      onChange={choose}
    />
  );
}
