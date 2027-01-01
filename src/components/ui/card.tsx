/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Avatar } from "./avatar";
import { Image } from "./image";
import { Price } from "./price";
import { Rating } from "./rating";
import { journalImageRecord } from "../../content/journal";
import { localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import text from "../../text/ui.json";

/** Plain, JSON-serializable image reference — Card never imports a domain image type. */
type CardImage = { src: string; alt: string; width?: number; height?: number };

const LINK_CARD = "group flex flex-col rounded-card border border-line-strong bg-surface hover:frame active:frame";

/** The shared card image block: `bg-block`, always rendered even with no `image`. */
function CardMedia({ image, className }: { image?: CardImage; className?: string }) {
  return (
    <span className={cn("block aspect-media w-full overflow-hidden rounded-media bg-block", className)}>
      {image && (
        <Image
          projectRecord={journalImageRecord(image)}
          src={image.src}
          alt={image.alt}
          width={image.width ?? 800}
          height={image.height ?? 1000}
          className="size-full object-cover"
        />
      )}
    </span>
  );
}

type ProductProps = HTMLAttributes<HTMLElement> & {
  className?: string;
  title: string;
  href: string;
  image?: CardImage;
  price: number;
  compareAtPrice?: number;
  currency?: string;
  /** Short line under the price, e.g. "Ethiopia · Washed". Not shown in the compact grid treatment — kept for callers that still pass it. */
  excerpt?: string;
  /** Rendered above the title — an availability/category Badge, typically. */
  meta?: ReactNode;
};

/** A shop grid tile: 1px black border on white, image on top, price below. The whole card is one link. */
function Product({ title, href, image, price, compareAtPrice, currency, meta, className, ...props }: ProductProps) {
  return (
    <article className={cn(LINK_CARD, className)} {...props}>
      <a href={localPath(href)} className="focus-ring flex flex-1 flex-col">
        <CardMedia image={image} />
        <span className="flex flex-1 flex-col gap-xs p-xl">
          {meta && <span className="**:pointer-events-none">{meta}</span>}
          <span className="text-body font-medium text-ink">{title}</span>
          <Price.Root amount={price} compareAtPrice={compareAtPrice} currency={currency} className="text-small" />
        </span>
      </a>
    </article>
  );
}

type ArticleProps = HTMLAttributes<HTMLElement> & {
  className?: string;
  title: string;
  href: string;
  image?: CardImage;
  excerpt?: string;
  /** e.g. "5 min read", "12 Mar 2026 · 5 min read". */
  meta?: ReactNode;
  /** On the black band the card stays white, with a white border instead of black. */
  inverse?: boolean;
};

/** A journal grid tile: cover image, title, meta line (date · read time). White card, black hairline border (white border on the black band). */
function Article({ title, href, image, excerpt, meta, inverse, className, ...props }: ArticleProps) {
  return (
    <article className={cn(LINK_CARD, inverse && "border-surface", className)} {...props}>
      <a href={localPath(href)} className="focus-ring flex flex-1 flex-col">
        <CardMedia image={image} />
        <span className="flex flex-1 flex-col gap-xs p-xl text-ink">
          <span className="text-h3 font-medium">{title}</span>
          {excerpt && <span className="text-body">{excerpt}</span>}
          {meta && <span className="text-small">{meta}</span>}
        </span>
      </a>
    </article>
  );
}

type CategoryProps = HTMLAttributes<HTMLElement> & {
  className?: string;
  title: string;
  href: string;
  image?: CardImage;
  excerpt?: string;
};

/** A shop/journal category tile: square on a desktop, and on a tablet when it has an image. 1px black border on white, name (and optional description) bottom-left; an optional image sits behind at reduced presence. */
function Category({ title, href, image, excerpt, className, ...props }: CategoryProps) {
  return (
    <article className={cn(LINK_CARD, className)} {...props}>
      <a href={localPath(href)} className={cn("focus-ring relative flex w-full flex-col justify-end overflow-hidden p-xl desktop:aspect-tile", image && "min-landscape:aspect-tile")}>
        {image && (
          <Image src={image.src} alt="" width={image.width ?? 800} height={image.height ?? 800} className="absolute inset-0 size-full object-cover opacity-subdued" />
        )}
        <span className="relative flex flex-col gap-2xs">
          <span className="text-body font-medium text-ink">{title}</span>
          {excerpt && <span className="text-small text-ink">{excerpt}</span>}
        </span>
      </a>
    </article>
  );
}

type TestimonialProps = HTMLAttributes<HTMLElement> & {
  className?: string;
  quote: string;
  customerName: string;
  customerTitle?: string;
  company?: string;
  avatar?: CardImage;
  rating?: number;
  /** The product the quote is about, linked under the attribution. */
  product?: { title: string; href: string };
};

/** A customer quote card: not a link — a static blockquote with attribution, an optional rating and an optional product link, in a 1px black border on white. */
function Testimonial({ quote, customerName, customerTitle, company, avatar, rating, product, className, ...props }: TestimonialProps) {
  const byline = [customerTitle, company].filter(Boolean).join(", ");
  return (
    <figure className={cn("flex flex-col gap-md rounded-card border border-line-strong bg-surface p-xl", className)} {...props}>
      {typeof rating === "number" && <Rating.Root value={rating} size="sm" />}
      <blockquote className="flex-1 text-body text-ink">{fill(text.quote, { quote })}</blockquote>
      <figcaption className="flex items-center gap-sm">
        <Avatar.Root name={customerName} src={avatar?.src} size="sm" />
        <span className="flex flex-col">
          <span className="text-small font-medium text-ink">{customerName}</span>
          {byline && <span className="text-small text-ink">{byline}</span>}
          {product && (
            <a href={localPath(product.href)} className="link-text text-small text-ink">{product.title}</a>
          )}
        </span>
      </figcaption>
    </figure>
  );
}

export const Card = {
  Article,
  Category,
  Product,
  Testimonial
};

export type { ArticleProps, CardImage, CategoryProps, ProductProps, TestimonialProps };
