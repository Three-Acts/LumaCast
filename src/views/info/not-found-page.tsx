import { isSiteLinkEnabled } from "../../site-capabilities";
import { Section } from "../../components/layout/section";
import { ArrowIcon } from "../../components/ui/button";
import { Typography } from "../../components/ui/typography";
import { localPath } from "../../lib/locale";
import { links } from "../../text/layout.json";
import text from "../../text/not-found.json";

const LINKS = [
  { label: links.shop, href: "/shop" },
  { label: links.journal, href: "/blog" },
  { label: links.docs, href: "/docs" },
  { label: links.contact, href: "/contact" }
].filter((link) => isSiteLinkEnabled(link.href));

/**
 * `/404`. No search box — the storefront has no site search yet — so this
 * offers a bordered module of the four routes most likely to recover a
 * lost visitor instead.
 */
export function NotFoundPage({ isOffline }: { isOffline: (href: string) => boolean }) {
  return (
    <Section.Root>
      <Section.Container className="max-w-measure text-center">
        <Typography.Eyebrow className="justify-center">{text.eyebrow}</Typography.Eyebrow>
        <Typography.Display as="h1" className="mt-lg">
          {text.title}
        </Typography.Display>
        <Typography.Lede className="mx-auto mt-xl">
          {text.lede}
        </Typography.Lede>

        <ul className="mt-4xl flex flex-col divide-y divide-line border border-line-strong rounded-card bg-surface text-start">
          {LINKS.filter((link) => !isOffline(link.href)).map((link) => (
            <li key={link.href}>
              <a
                href={localPath(link.href)}
                className="focus-ring flex items-center justify-between px-xl py-md text-body font-medium text-ink transition-colors fills desktop:px-2xl"
              >
                {link.label}
                <ArrowIcon />
              </a>
            </li>
          ))}
        </ul>
      </Section.Container>
    </Section.Root>
  );
}

export default NotFoundPage;
