/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/class-names";
import { Image } from "./image";
import type { ImageRef } from "@three-acts/sdk/content";
import { journalImageRecord } from "../../content/journal";
import { mediaUrl, projectMediaUrl } from "../../lib/media";

type AvatarSize = "sm" | "md" | "lg";

const SIZE: Record<AvatarSize, string> = {
  sm: "size-2xl text-small",
  md: "size-4xl text-small",
  lg: "size-5xl text-lede"
};

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

type RootProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  className?: string;
  /** Photo URL. Omit to fall back to initials derived from `name`. */
  src?: string;
  portrait?: ImageRef;
  /** Person's full name — used for the image `alt` and for the initials fallback. */
  name: string;
  size?: AvatarSize;
};

/** A person's photo (author byline, testimonial, reviewer) with an initials fallback when there's no image. Square, per the system's radius-0 shape language. */
function Root({ src, portrait, name, size = "md", className, ...props }: RootProps) {
  const record = journalImageRecord(portrait);
  const image = record ? projectMediaUrl(record, portrait?.src) : mediaUrl(portrait?.src ?? src);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block font-medium text-ink",
        SIZE[size],
        className
      )}
      {...props}
    >
      {image ? (
        <Image src={portrait?.src ?? image} projectRecord={record} alt={name} className="size-full object-cover" width={128} height={128} />
      ) : (
        <span role="img" aria-label={name}>
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
}

export const Avatar = {
  Root
};

export type { AvatarSize, RootProps as AvatarRootProps };
