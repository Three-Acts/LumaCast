import type { CmsRecord } from "@three-acts/sdk/cms";
import { displayLocale, sortFaqs, toFaq, type Faq, type SiteSettings } from "@three-acts/sdk/content";
import { FAQ_TOPICS } from "../views/faq/topics";

export type FaqLanguage = { language: string; label: string; path: string };
export type FaqEdition = FaqLanguage & { faqs: Faq[] };

function link(language: string, path: string): FaqLanguage {
  const label = new Intl.DisplayNames(language, { type: "language" }).of(new Intl.Locale(language).baseName) || language;
  return { language, label, path };
}

function complete(faq: Faq | null): faq is Faq {
  return Boolean(faq?.question.trim() && faq.answer.trim() && FAQ_TOPICS.some(topic => topic.value === faq.topic));
}

/** Only public snapshots participate in fallback. Even in isolated preview,
 * a working copy can replace its own question but never a different language. */
export function faqEditions(
  rows: CmsRecord[], { locale, faqLanguages }: Pick<SiteSettings, "locale" | "faqLanguages">,
  previewId?: string, baseline?: CmsRecord
) {
  const selected = previewId && rows.find(row => row.id === previewId);
  const snapshots = rows.filter(row => row.publishStatus === "published");
  if (selected && selected.publishStatus !== "published" && selected.publishStatus !== "not_published"
    && baseline?.publishStatus === "published" && baseline.id === selected.id) snapshots.push(baseline);
  const live = snapshots.map(toFaq).filter(complete);
  const originals = sortFaqs(live.filter(faq => !faq.translationOf && !faq.language));
  const siteEdition = { ...link(locale, "/faq"), faqs: originals.map(faq => ({ ...faq, language: locale })) };
  const enabled = new Set((faqLanguages ?? []).map(displayLocale).filter((tag): tag is string => Boolean(tag && tag !== locale && tag.length <= 255)));
  const sources = new Set(originals.map(faq => faq.id));
  const translations = new Map<string, Map<string, Faq | null>>();
  for (const faq of live) {
    if (!faq.translationOf || !sources.has(faq.translationOf)) continue;
    const language = displayLocale(faq.language);
    if (!language || !enabled.has(language)) continue;
    const variants = translations.get(faq.translationOf) ?? new Map<string, Faq | null>();
    // A conflicting pair must never resolve by incidental API ordering.
    variants.set(language, variants.has(language) ? null : { ...faq, language });
    translations.set(faq.translationOf, variants);
  }

  function edition(language: string): FaqEdition {
    const faqs = siteEdition.faqs.map(original => {
      // A visitor chose one language. The site's switcher order must not
      // substitute an unrelated translation for a missing answer.
      const chosen = translations.get(original.id)?.get(language);
      return chosen ? { ...chosen, topic: original.topic, sortOrder: original.sortOrder } : original;
    });
    return { ...link(language, `/faq/${language}`), faqs };
  }

  const editions = [...enabled].filter(tag => [...translations.values()].some(group => group.get(tag))).map(edition);
  const links = editions.length ? [siteEdition, ...editions].map(({ language, path, label }) => ({ language, path, label })) : [];
  let preview: FaqEdition | undefined;
  if (selected) {
    const draft = toFaq(selected);
    if (draft) {
      const language = displayLocale(draft.language) ?? locale;
      const base = language === locale ? siteEdition : edition(language);
      const source = draft.translationOf ?? draft.id;
      // Only translations inherit placement. Preview a moved original at
      // its working topic and position, leaving the live editions untouched.
      const original = draft.translationOf ? originals.find(faq => faq.id === source) : undefined;
      const question = { ...draft, language, topic: original?.topic ?? draft.topic, sortOrder: original?.sortOrder ?? draft.sortOrder };
      preview = { ...base, faqs: sortFaqs([...base.faqs.filter(faq => (faq.translationOf ?? faq.id) !== source), question]) };
    }
  }
  return { originals, siteEdition, editions, links, preview };
}
