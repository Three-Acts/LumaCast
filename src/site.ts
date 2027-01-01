import { bookingPages, isSiteLinkEnabled } from "./site-capabilities";
import text from "./text/layout.json";

export type NavLink = { label: string; href: string };

export type FooterNavGroup = { title: string; links: NavLink[] };

export type OpeningHours = { days: string; hours: string };

/** Brand defaults used until site settings are published in Source. */
export const site = {
  name: "LumaCast",
  // `site` from astro.config.mjs (sourced from VITE_SITE_URL at build time,
  // derived from the Vercel project on production, or thrown on a
  // misconfigured production build — see astro.config.mjs `resolveSiteUrl`).
  url: (import.meta.env?.SITE ?? "").replace(/\/+$/, ""),
  description: text.defaultDescription,
  locale: "en_US",
  twitter: "@threeacts",
  email: "hello@threeacts.dev",
  phone: "+27 21 000 0000",
  phoneHref: "+27210000000",
  address: text.address,
  /** Optional, complete sentences. They stay blank unless the site has a response commitment. */
  replies: text.replies,
  /** Support hours (SAST). */
  hours: Object.values(text.hours),
  social: [
    { label: "GitHub", href: "https://github.com/Three-Acts" },
    { label: "X", href: "https://x.com/threeacts" },
    { label: "LinkedIn", href: "https://www.linkedin.com/company/threeacts" }
  ]
} as const;

/** Where search engines should credit a page: the live site during a staging build, otherwise this build's own address. */
export const canonicalOrigin: string = import.meta.env?.SITE_CANONICAL_ORIGIN || site.url;

// To the only booking page, or to the list of them. See docs/bookings.md.
const bookingLink: NavLink[] = bookingPages.length ? [{ label: text.links.book, href: bookingPages[0].path }] : [];

/** Public primary navigation, decoupled from the page files so content routes can appear too. */
export const navLinks: NavLink[] = [
  { label: text.links.journal, href: "/blog" },
  { label: text.links.docs, href: "/docs" },
  { label: text.links.about, href: "/about" },
  { label: text.links.faq, href: "/faq" },
  { label: text.links.agencies, href: "/agencies" },
  { label: text.links.contact, href: "/contact" },
  ...bookingLink
].filter((link) => isSiteLinkEnabled(link.href));

/** Footer nav columns: Shop / Journal / Company / Help. */
export const footerNav: FooterNavGroup[] = [
  {
    title: text.footerGroups.shop,
    links: [
      { label: text.links.everything, href: "/shop" },
      { label: text.links.apps, href: "/shop/category/apps" },
      { label: text.links.packages, href: "/shop/category/packages" },
      { label: text.links.modules, href: "/shop/category/modules" },
      { label: text.links.themes, href: "/shop/category/themes" },
      { label: text.links.integrations, href: "/shop/category/integrations" },
      { label: text.links.licenses, href: "/shop/category/licenses" },
      { label: text.links.services, href: "/shop/category/services" },
      { label: text.links.bundles, href: "/shop/category/bundles" }
    ]
  },
  {
    title: text.footerGroups.journal,
    links: [
      { label: text.links.allPosts, href: "/blog" },
      { label: text.links.guides, href: "/blog/category/guides" },
      { label: text.links.architecture, href: "/blog/category/architecture" },
      { label: text.links.releaseNotes, href: "/blog/category/release-notes" }
    ]
  },
  {
    title: text.footerGroups.company,
    links: [
      { label: text.links.about, href: "/about" },
      { label: text.links.docs, href: "/docs" },
      { label: text.links.changelog, href: "/changelog" },
      { label: text.links.careers, href: "/careers" },
      { label: text.links.agencies, href: "/agencies" }
    ]
  },
  {
    title: text.footerGroups.help,
    links: [
      { label: text.links.faq, href: "/faq" },
      { label: text.links.licenses, href: "/licenses" },
      { label: text.links.refunds, href: "/refunds" },
      { label: text.links.contact, href: "/contact" },
      ...bookingLink,
      { label: text.links.terms, href: "/terms" },
      { label: text.links.privacy, href: "/privacy" }
    ]
  }
].map((group) => ({ ...group, links: group.links.filter((link) => isSiteLinkEnabled(link.href)) }))
  .filter((group) => group.links.length > 0);
