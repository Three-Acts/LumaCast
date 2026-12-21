import assert from "node:assert/strict";
import test from "node:test";
import { toProduct } from "@three-acts/sdk/commerce";
import { createSiteContent } from "../src/content/source";

test("offline content retains the starter's pages, catalogue and redirects", async () => {
  const demo = createSiteContent({ CONTENT_SOURCE: "mock" });
  const [articles, authors, articleCategories, products, productCategories, faqs, testimonials, settings, pageSettings, redirects] =
    await Promise.all([
      demo.listArticles(),
      demo.listAuthors(),
      demo.listArticleCategories(),
      demo.listProducts(toProduct),
      demo.listProductCategories(),
      demo.listFaqs(),
      demo.listTestimonials(),
      demo.getSiteSettings(),
      demo.listPageSettings(),
      demo.listRedirects()
    ]);

  assert.ok(articles.some(({ slug }) => slug === "draft-queued-live-how-publishing-works"));
  assert.ok(products.some(({ slug }) => slug === "single-site-license"));
  assert.ok(articleCategories.length && authors.length && productCategories.length && faqs.length && testimonials.length);
  assert.ok(settings?.siteName && pageSettings.length && redirects.length);
  assert.ok(articles.every(({ authorSlug }) => authors.some(({ slug }) => slug === authorSlug)));
  const pages = await demo.listRecords("articles");
  assert.ok(pages.every((record) => record.publishStatus === "published" && !("liveValues" in record)));
  await assert.rejects(demo.listRecords("orders"), { code: "not_found" });
});
