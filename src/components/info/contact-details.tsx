import { site } from "../../site";
import common from "../../text/common.json";
import text from "../../text/contact.json";

/**
 * The bordered "get in touch" module for `/contact`'s left column: email,
 * support hours, address and social links, all read from `site.ts` so this
 * never drifts from the footer/JSON-LD copy of the same facts.
 */
export function ContactDetails({ orderHelp = false }: { orderHelp?: boolean }) {
  return (
    <div className="flex flex-col gap-2xl border border-line-strong rounded-card bg-surface p-xl desktop:p-2xl">
      <div className="flex flex-col gap-xs">
        <h2 className="text-small uppercase tracking-eyebrow text-ink">{common.fields.email}</h2>
        <a href={`mailto:${site.email}`} className="link-plain w-fit text-body text-ink">
          {site.email}
        </a>
        {orderHelp && (
          <section className="mt-md flex flex-col gap-2xs text-ink" id="order-help">
            <h3 className="text-body font-medium">{text.orderHelp.title}</h3>
            <p className="text-small">{text.orderHelp.body}</p>
          </section>
        )}
      </div>

      <div className="flex flex-col gap-xs border-t border-line pt-xl">
        <h2 className="text-small uppercase tracking-eyebrow text-ink">{text.hoursTitle}</h2>
        <dl className="flex flex-col gap-2xs">
          {site.hours.map((entry) => (
            <div key={entry.days} className="flex flex-wrap justify-between gap-md text-body text-ink">
              <dt>{entry.days}</dt>
              <dd>{entry.hours}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-xs border-t border-line pt-xl">
        <h2 className="text-small uppercase tracking-eyebrow text-ink">{common.fields.address}</h2>
        <address className="not-italic text-body text-ink">
          {site.address.street}
          <br />
          {site.address.locality}, {site.address.postalCode}
          <br />
          {site.address.country}
        </address>
      </div>

      <div className="flex flex-col gap-xs border-t border-line pt-xl">
        <h2 className="text-small uppercase tracking-eyebrow text-ink">{text.socialTitle}</h2>
        <ul className="flex flex-wrap gap-md">
          {site.social.map((link) => (
            <li key={link.label}>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="link-plain text-body text-ink"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default ContactDetails;
