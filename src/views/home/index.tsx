import type { Article, Faq, Testimonial } from "@three-acts/sdk/content";
import type { Product, ProductCategory } from "@three-acts/sdk/commerce";
import { CtaSection } from "../../components/home/cta-section";
import { FaqTeaserSection } from "../../components/home/faq-teaser-section";
import { FeaturedProductsSection } from "../../components/home/featured-products-section";
import { HeroSection } from "../../components/home/hero-section";
import { mediaUrl } from "../../lib/media";
import { siteCapabilities } from "../../site-capabilities";
import { IntroSection } from "../../components/home/intro-section";
import { JournalSection } from "../../components/home/journal-section";
import { ShopByCategorySection } from "../../components/home/shop-by-category-section";
import { StatSection } from "../../components/home/stat-section";
import { TestimonialsSection } from "../../components/home/testimonials-section";
import { pickFaqTeaser, pickFeaturedArticles, pickFeaturedProducts, pickFeaturedTestimonials, withTestimonialProducts } from "./select";

type HomePageProps = {
  products: Product[];
  categories: ProductCategory[];
  articles: Article[];
  testimonials: Testimonial[];
  faqs: Faq[];
};

/**
 * The `/` route: hero, trust stats, "what's in the box" categories, featured
 * products, the "why Three Acts" story band, the black "from the journal"
 * band, agency testimonials, an FAQ teaser and a closing CTA — every section
 * a small component under `components/home/`, every data point sourced from
 * `@three-acts/sdk/content` / `@three-acts/sdk/commerce` loaders (see
 * `src/content/loaders.ts`).
 */
export function HomePage({ products, categories, articles, testimonials, faqs }: HomePageProps) {
  const featuredProducts = pickFeaturedProducts(products, 6);
  const featuredArticles = pickFeaturedArticles(articles, 3);
  const featuredTestimonials = withTestimonialProducts(pickFeaturedTestimonials(testimonials, 3, 4), products);
  const faqTeaser = pickFaqTeaser(faqs, 4);
  const heroImage = featuredProducts.find((product) => mediaUrl(product.images[0]?.src))?.images[0];
  const rowImages = featuredProducts.flatMap((product) => product.images.slice(0, 1));

  return (
    <>
      <HeroSection coverImage={heroImage} />
      <StatSection />
      {siteCapabilities.commerce && <ShopByCategorySection categories={categories} />}
      {siteCapabilities.commerce && <FeaturedProductsSection products={featuredProducts} />}
      <IntroSection images={rowImages} />
      <JournalSection articles={featuredArticles} />
      <TestimonialsSection testimonials={featuredTestimonials} />
      <FaqTeaserSection faqs={faqTeaser} />
      <CtaSection />
    </>
  );
}
