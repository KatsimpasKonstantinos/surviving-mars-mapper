import { LANGUAGES, setLanguage, useTranslate } from '../i18n';

/** Switches between English and German */
export default function LanguageToggle() {
  const t = useTranslate();
  return (
    <div className="segmented language-toggle" role="group" aria-label={t('Language')}>
      {LANGUAGES.map(({ id, short, name }) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-label={name}
          title={name}
          aria-pressed={t.lang === id}
          onClick={() => setLanguage(id)}
        >
          {short}
        </button>
      ))}
    </div>
  );
}
