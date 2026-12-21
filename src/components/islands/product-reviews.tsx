import { useEffect, useRef, useState, useSyncExternalStore, type SubmitEvent } from "react";
import { shopApiPaths, type ProductReview, type SubmitReviewRequest } from "@three-acts/sdk/commerce";
import { ApiRequestError } from "@three-acts/sdk";
import { apiFetch } from "../../lib/api-client";
import { formatDate } from "../../lib/format";
import { sessionStore } from "../../lib/session-store";
import { Section } from "../layout/section";
import { readReviewReceipt, RECEIPT_LIFETIME, reviewReceiptKey, saveReviewReceipt } from "../shop/review-receipt";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";
import { Rating } from "../ui/rating";

type FetchStatus = "loading" | "loaded" | "error";

/** Shared runtime fetch: both the summary and full variants below call this independently (each is its own Astro island/root), so each keeps its own small state. */
function useProductReviews(slug: string) {
  const [status, setStatus] = useState<FetchStatus>("loading");
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    apiFetch<{ reviews: ProductReview[] }>(shopApiPaths.reviews(slug))
      .then((data) => {
        if (cancelled) return;
        const sorted = [...data.reviews].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
        setReviews(sorted);
        setStatus("loaded");
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug, attempt]);

  function retry() {
    setStatus("loading");
    setAttempt((current) => current + 1);
  }

  return { status, reviews, retry };
}

/** `Rating` + review count, linking down to the full `#reviews` section. Server-rendered (and pre-hydration) output is always "Loading reviews" — this is the "summary slot" the product page's static shell shows before the island's runtime fetch resolves. */
function ReviewsSummary({ slug }: { slug: string }) {
  const { status, reviews } = useProductReviews(slug);

  if (status === "loading") {
    return <p className="text-small text-ink">Loading reviews</p>;
  }
  if (status === "error") {
    return null;
  }
  if (reviews.length === 0) {
    return (
      <a href="#reviews" className="focus-ring text-small text-ink underline decoration-hairline underline-offset-sm hover:no-underline">
        No published reviews yet
      </a>
    );
  }

  const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;

  return (
    <a href="#reviews" className="focus-ring inline-flex items-center gap-xs">
      <Rating.Root value={average} count={reviews.length} size="sm" />
    </a>
  );
}

const RATING_OPTIONS: Array<{ value: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { value: 5, label: "5 — Excellent" },
  { value: 4, label: "4 — Good" },
  { value: 3, label: "3 — Average" },
  { value: 2, label: "2 — Poor" },
  { value: 1, label: "1 — Terrible" }
];

type ReviewFormValues = { title: string; customerName: string; customerEmail: string; rating: string; body: string };

const EMPTY_FORM: ReviewFormValues = { title: "", customerName: "", customerEmail: "", rating: "", body: "" };

function currentReviewer() {
  return import.meta.env.SITE_AUTH ? sessionStore.getState()?.user.id ?? null : null;
}

type ReviewFormProps = {
  slug: string;
  receiptKey: string;
  submitting: boolean;
  onSubmittingChange: (submitting: boolean) => void;
  onSubmitted: (id: string, returnFocus: boolean) => void;
};

function ReviewForm({ slug, receiptKey, submitting, onSubmittingChange, onSubmitted }: ReviewFormProps) {
  const [values, setValues] = useState<ReviewFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const errorMessage = useRef<HTMLSpanElement>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (formError && document.activeElement === document.body) errorMessage.current?.focus();
  }, [formError]);

  function set<K extends keyof ReviewFormValues>(key: K, value: ReviewFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const isAuthor = () => reviewReceiptKey(slug, currentReviewer()) === receiptKey;
    if (request.current || !isAuthor()) return;
    const form = event.currentTarget;
    const nextErrors: Record<string, string> = {};
    if (!values.title.trim()) nextErrors.title = "Give your review a title.";
    else if (values.title.trim().length > 120) nextErrors.title = "Use 120 characters or fewer.";
    if (!values.customerName.trim()) nextErrors.customerName = "Your name is required.";
    else if (values.customerName.trim().length > 80) nextErrors.customerName = "Use 80 characters or fewer.";
    if (values.customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.customerEmail.trim())) {
      nextErrors.customerEmail = "Enter a valid email address or leave this blank.";
    }
    if (!values.rating) nextErrors.rating = "Choose a rating.";
    if (!values.body.trim()) nextErrors.body = "Tell us what you thought.";
    else if (values.body.trim().length > 3000) nextErrors.body = "Use 3,000 characters or fewer.";
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => {
        if (form.contains(document.activeElement)) form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }

    const payload: SubmitReviewRequest = {
      title: values.title.trim(),
      customerName: values.customerName.trim(),
      rating: Number(values.rating) as 1 | 2 | 3 | 4 | 5,
      body: values.body.trim()
    };
    if (values.customerEmail.trim()) payload.customerEmail = values.customerEmail.trim();

    request.current = new AbortController();
    const { signal } = request.current;
    const isCurrent = () => !signal.aborted && isAuthor();
    onSubmittingChange(true);
    try {
      const { review } = await apiFetch<{ review: ProductReview }>(shopApiPaths.reviews(slug), {
        method: "POST",
        body: JSON.stringify(payload),
        signal
      });
      if (isCurrent()) onSubmitted(review.id, form.contains(document.activeElement) || document.activeElement === document.body);
    } catch (thrown) {
      if (isCurrent()) setFormError(thrown instanceof ApiRequestError ? thrown.message : "Something went wrong. Try again.");
    } finally {
      request.current = null;
      if (isCurrent()) onSubmittingChange(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-busy={submitting}>
      <fieldset disabled={submitting} className="flex min-w-0 flex-col gap-lg border border-line-strong rounded-card bg-surface p-xl">
        <Field.Root label="Review title" error={errors.title} required>
          <Field.Input
            value={values.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="Sum it up in a few words"
          />
        </Field.Root>
        <div className="grid gap-lg min-landscape:grid-cols-2">
          <Field.Root label="Your name" error={errors.customerName} required>
            <Field.Input value={values.customerName} onChange={(event) => set("customerName", event.target.value)} autoComplete="name" />
          </Field.Root>
          <Field.Root label="Email" hint="Optional — never shown publicly." error={errors.customerEmail}>
            <Field.Input type="email" value={values.customerEmail} onChange={(event) => set("customerEmail", event.target.value)} autoComplete="email" />
          </Field.Root>
        </div>
        <Field.Root label="Rating" error={errors.rating} required>
          <Field.Select value={values.rating} onChange={(event) => set("rating", event.target.value)}>
            <option value="" disabled>
              Select a rating
            </option>
            {RATING_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Field.Select>
        </Field.Root>
        <Field.Root label="Your review" error={errors.body} required>
          <Field.Textarea value={values.body} onChange={(event) => set("body", event.target.value)} rows={5} />
        </Field.Root>
        {formError && (
          <Notice.Root tone="error">
            <span ref={errorMessage} tabIndex={-1} className="focus-ring">{formError}</span>
          </Notice.Root>
        )}
        <Button.Root type="submit" loading={submitting} className="w-fit">
          Submit review
        </Button.Root>
      </fieldset>
    </form>
  );
}

function ReviewsList({ reviews }: { reviews: ProductReview[] }) {
  if (reviews.length === 0) {
    return <EmptyState.Root title="No reviews published" />;
  }
  return (
    <ul className="flex flex-col gap-xl">
      {reviews.map((review) => (
        <li key={review.id} className="wrap-anywhere border-b border-line pb-xl last:border-none last:pb-0">
          <div className="flex flex-wrap items-center gap-sm">
            <Rating.Root value={review.rating} size="sm" />
            {review.verifiedPurchase && <Badge.Root tone="success">Verified purchase</Badge.Root>}
          </div>
          <p className="mt-sm text-body font-medium text-ink">{review.title}</p>
          <p className="mt-xs text-body text-ink">{review.body}</p>
          <p className="mt-sm text-small text-ink">
            {review.customerName} · {formatDate(review.submittedAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

type ReviewWriterProps = { slug: string; receiptKey: string; reviews: ProductReview[]; loading: boolean };

/** The POST confirms submission only. Publication comes exclusively from the public GET. */
function ReviewWriter({ slug, receiptKey, reviews, loading }: ReviewWriterProps) {
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [{ receipt, fresh }, setConfirmation] = useState(() => ({ receipt: readReviewReceipt(receiptKey), fresh: false }));
  const toggle = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLSpanElement>(null);
  const focusConfirmation = useRef(false);
  const approved = reviews.some(({ id }) => id === receipt?.id);
  const showReceipt = receipt && !approved && (fresh || !loading);

  useEffect(() => {
    if (!receipt) return;
    if (approved) {
      saveReviewReceipt(receiptKey, null);
      return;
    }
    if (focusConfirmation.current) {
      confirmation.current?.focus();
      focusConfirmation.current = false;
    }
    const timeout = setTimeout(() => {
      saveReviewReceipt(receiptKey, null);
      setConfirmation({ receipt: null, fresh: false });
    }, receipt.createdAt + RECEIPT_LIFETIME - Date.now());
    return () => clearTimeout(timeout);
  }, [approved, receipt, receiptKey]);

  return (
    <>
      <Section.Header
        title="Reviews"
        action={
          <Button.Root
            ref={toggle}
            type="button"
            variant="secondary"
            size="sm"
            disabled={submitting}
            onClick={() => setShowForm((current) => !current)}
            aria-expanded={showForm}
          >
            {showForm ? "Cancel" : showReceipt ? "Write another review" : "Write a review"}
          </Button.Root>
        }
      />

      {showReceipt && (
        <Notice.Root tone="success" className="mb-2xl">
          <span ref={confirmation} tabIndex={-1} className="focus-ring">
            {fresh ? "Thanks. Your review is awaiting approval." : "You submitted a review for approval."}
          </span>
          <Button.Root
            variant="ghost"
            size="sm"
            onClick={() => {
              saveReviewReceipt(receiptKey, null);
              setConfirmation({ receipt: null, fresh: false });
              toggle.current?.focus();
            }}
          >
            Dismiss
          </Button.Root>
        </Notice.Root>
      )}
      {showForm && (
        <ReviewForm
          slug={slug}
          receiptKey={receiptKey}
          submitting={submitting}
          onSubmittingChange={setSubmitting}
          onSubmitted={(id, returnFocus) => {
            focusConfirmation.current = returnFocus;
            setConfirmation({ receipt: saveReviewReceipt(receiptKey, id), fresh: true });
            setShowForm(false);
          }}
        />
      )}
    </>
  );
}

function ReviewsFull({ slug }: { slug: string }) {
  const { status, reviews, retry } = useProductReviews(slug);
  const reviewer = useSyncExternalStore(sessionStore.subscribe, currentReviewer, () => null);
  const receiptKey = reviewReceiptKey(slug, reviewer);
  const list = useRef<HTMLDivElement>(null);

  return (
    <div id="reviews" className="scroll-mt-6xl">
      <ReviewWriter key={receiptKey} slug={slug} receiptKey={receiptKey} reviews={reviews} loading={status === "loading"} />
      <div ref={list} className="focus-ring mt-2xl" tabIndex={-1}>
        {status === "loading" && <p role="status" className="text-small text-ink">Loading reviews…</p>}
        {status === "error" && (
          <Notice.Root tone="error">
            We couldn’t load reviews.
            <Button.Root
              className="ml-sm"
              variant="secondary"
              size="sm"
              onClick={() => {
                list.current?.focus();
                retry();
              }}
            >
              Retry
            </Button.Root>
          </Notice.Root>
        )}
        {status === "loaded" && <ReviewsList reviews={reviews} />}
      </div>
    </div>
  );
}

export type ProductReviewsProps = {
  slug: string;
  /** "summary" (Rating + count, used near the title) or "full" (the list + write-review form, used in the page's Reviews section). Each variant fetches independently — they're separate Astro islands. */
  variant?: "summary" | "full";
};

/**
 * Fetches a product's approved reviews at runtime (there's no build-time way
 * to read a `data`-mode collection like `product-reviews` — see
 * `@three-acts/sdk/content`'s docstring) and renders either the compact rating
 * summary or the full reviews section + write-review form.
 */
export function ProductReviews({ slug, variant = "full" }: ProductReviewsProps) {
  if (import.meta.env?.SITE_READ_ONLY) {
    return variant === "summary" ? null : (
      <div id="reviews" className="scroll-mt-6xl">
        <Section.Header title="Reviews" />
        <p className="text-body text-ink">Customer reviews are unavailable in preview.</p>
      </div>
    );
  }
  return variant === "summary" ? <ReviewsSummary slug={slug} /> : <ReviewsFull slug={slug} />;
}

export default ProductReviews;
