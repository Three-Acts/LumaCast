import { languageName, localPath } from "../../lib/locale";
import text from "../../text/layout.json";

type LanguageSwitcherProps = {
  /** The page's address without a language. */
  path: string;
  current: string;
  defaultLocale: string;
  languages: readonly string[];
  /** Opens in place, inside another menu. */
  inline?: boolean;
};

/** Plain links to this page in the website's other languages. Renders nothing when there is only one. */
export function LanguageSwitcher({ path, current, defaultLocale, languages, inline }: LanguageSwitcherProps) {
  if (!languages.length) return null;
  const offered = [defaultLocale, ...languages];
  return (
    <details className="group/language relative" data-menu>
      <summary className="link-plain flex cursor-pointer list-none items-center gap-xs whitespace-nowrap text-body text-ink [&::-webkit-details-marker]:hidden">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-lg shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2.5 10h15M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Zm0 0c2.4 2.1 3.6 4.6 3.6 7.5s-1.2 5.4-3.6 7.5c-2.4-2.1-3.6-4.6-3.6-7.5s1.2-5.4 3.6-7.5Z" />
        </svg>
        <span className="sr-only">{text.languageNow}</span>
        {languageName(current, offered)}
      </summary>
      <nav
        aria-label={text.language}
        data-language-picker
        className={inline ? "mt-xs flex flex-col gap-2xs ps-xl" :
          "absolute end-0 top-full z-overlay mt-xl flex max-h-menu-height min-w-max flex-col gap-2xs overflow-y-auto rounded-card border border-line-strong bg-surface py-md pe-md ps-xl"}
      >
        {offered.map((language) => (
          <a
            key={language}
            href={language === defaultLocale ? path : localPath(path, language)}
            hrefLang={language}
            lang={language}
            data-language={language}
            aria-current={language === current || undefined}
            className="link-plain link-mark py-xs text-body text-ink"
          >
            {languageName(language, offered)}
          </a>
        ))}
      </nav>
    </details>
  );
}
