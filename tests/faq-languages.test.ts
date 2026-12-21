import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CmsRecord } from "@three-acts/sdk/cms";
import { displayLocale } from "@three-acts/sdk/content";
import { faqEditions } from "../src/content/faq-languages";
import { formatDate, formatMoney } from "../src/lib/format";
import { FaqPage } from "../src/views/faq";

const settings = { locale: "en-ZA", faqLanguages: ["fr", "de", "es"] };
function row(id: string, sortOrder: number, language?: string, translationOf?: string, publishStatus: CmsRecord["publishStatus"] = "published"): CmsRecord {
  return {
    id, publishStatus, createdAt: "2026-09-25", modifiedAt: "2026-09-25",
    values: { question: id, topic: "general", answer: `Text for ${id}`, sortOrder, language, translationOf }
  };
}
const originals = [row("A", 1), row("B", 2), row("C", 3)];
const french = row("Français", 9, "fr", "A");
const german = row("Deutsch", 8, "de", "B");
const draft = row("Español", 12, "es", "B", "draft");

test("language routes and links require a complete, unique, published translation of a live original", () => {
  const unpublished = [...originals, draft, row("Queued", 1, "fr", "A", "queued_to_publish"), row("Orphan", 2, "de", "D")];
  const invalid = faqEditions([...unpublished, german, row("Duplicate", 1, "de", "B")], settings);
  assert.deepEqual(invalid.links, []);
  assert.deepEqual(invalid.editions, []);
  const disabled = faqEditions([...originals, french], { locale: "en-US-u-ca-gregory" });
  assert.deepEqual(disabled.links, []);
  assert.deepEqual(disabled.originals.map(faq => faq.id), ["A", "B", "C"]);
  const html = renderToStaticMarkup(createElement(FaqPage, { faqs: invalid.siteEdition.faqs, links: invalid.links, language: settings.locale }));
  assert.doesNotMatch(html, /FAQ language|Español|Orphan|Duplicate|Queued/);
});

test("switching languages preserves order and labels the original when only a different translation exists", () => {
  const result = faqEditions([...originals, german, french, draft], settings);
  assert.deepEqual(result.links.map(link => link.path), ["/faq", "/faq/fr", "/faq/de"]);
  const edition = result.editions[0];
  assert.deepEqual(edition.faqs.map(faq => [faq.language, faq.sortOrder]), [["fr", 1], ["en-ZA", 2], ["en-ZA", 3]]);
  assert.deepEqual(result.editions[1].faqs.map(faq => faq.language), ["en-ZA", "de", "en-ZA"]);
  const html = renderToStaticMarkup(createElement(FaqPage, {
    faqs: edition.faqs, links: result.links, language: edition.language, translationTitle: "FAQ · français"
  }));
  assert.match(html, /FAQ · français/);
  assert.doesNotMatch(html, /Frequently asked questions/);
  assert.doesNotMatch(html, /Shown in German|Text for Deutsch/);
  assert.match(html, /Shown in English \(South Africa\)/);
  assert.match(html, /lang="en-ZA" dir="auto">B/);
  assert.match(html, /Text for B/);
  assert.match(html, /href="\/faq\/de"/);
  assert.doesNotMatch(html, /Español|\/faq\/es/);
  const isolated = faqEditions([...originals, german, french, draft], settings, draft.id);
  assert.equal(isolated.preview?.faqs[1].id, draft.id);
  assert.deepEqual(isolated.editions, result.editions);
  const withdrawn = faqEditions([...originals, french, draft], settings);
  assert.deepEqual(withdrawn.links.map(link => link.path), ["/faq", "/faq/fr"]);
  assert.deepEqual(withdrawn.editions[0].faqs.map(faq => faq.id), ["Français", "B", "C"]);
});

test("an isolated draft overlays only its target while translations still use the published original", () => {
  const working = row("A", 1, undefined, undefined, "draft");
  working.values.question = "Unpublished change";
  working.values.topic = "orders";
  working.values.sortOrder = 4;
  const rows = [working, ...originals.slice(1), french, german, draft];
  const result = faqEditions(rows, settings, working.id, originals[0]);
  assert.equal(result.preview?.faqs[2].question, "Unpublished change");
  assert.equal(result.preview?.faqs[2].topic, "orders");
  assert.equal(result.siteEdition.faqs[0].question, "A");
  assert.equal(result.editions[0].faqs[0].question, "Français");
  assert.equal(result.editions[0].faqs[0].topic, "general");
  assert.deepEqual(result.links.map(link => link.path), ["/faq", "/faq/fr", "/faq/de"]);
  assert.doesNotMatch(JSON.stringify(result.editions), /Unpublished change|Español/);
  // Neither a different record's baseline nor a withdrawn row can reinstate the French page.
  assert.deepEqual(faqEditions(rows, settings, "A", originals[1]).links.map(link => link.path), ["/faq", "/faq/de"]);
  working.publishStatus = "not_published";
  assert.deepEqual(faqEditions(rows, settings, "A", originals[0]).links.map(link => link.path), ["/faq", "/faq/de"]);
});

test("a site's full display language controls dates and currency labels independently of settlement", () => {
  for (const tag of ["en_US", "en_ZA", "zh_Hant_TW", "zh-Hant-TW"]) {
    const locale = displayLocale(tag);
    assert.equal(locale, tag.replaceAll("_", "-"));
    assert.equal(formatDate("2026-09-25T00:01:00Z", locale), new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(Date.UTC(2026, 8, 25)));
    for (const currency of ["USD", "ZAR"]) {
      assert.equal(formatMoney(245.35, currency, locale), new Intl.NumberFormat(locale, { style: "currency", currency }).format(245.35));
    }
  }
  assert.equal(formatDate("2026-09-25T00:01:00Z", "en-ZA"), "25 September 2026");
});
