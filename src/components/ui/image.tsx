import type { CmsRecord } from "@three-acts/sdk/cms";
import type { ImgHTMLAttributes } from "react";
import { mediaUrl, projectMediaUrl } from "../../lib/media";

type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> & {
  src: string;
  alt: string;
  /** Original record returned by listProjectRecords, for static rendering only. */
  projectRecord?: CmsRecord;
};

/** Emits a direct Cloudflare URL. The surrounding layout owns the empty state. */
export function Image({ src, alt, projectRecord, loading = "lazy", decoding = "async", ...props }: ImageProps) {
  const url = projectRecord ? projectMediaUrl(projectRecord, src) : mediaUrl(src);
  return url ? <img {...props} src={url} alt={alt} loading={loading} decoding={decoding} /> : null;
}
