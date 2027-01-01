import type { TestimonialWithProduct } from "../../views/home/select";
import { Grid } from "../layout/grid";
import { Section } from "../layout/section";
import { Card } from "../ui/card";
import text from "../../text/home.json";

type TestimonialsSectionProps = {
  /** Already selected by the caller — featured testimonials, 3–4. */
  testimonials: TestimonialWithProduct[];
};

/** Quotes from the agencies shipping client sites on the template. */
export function TestimonialsSection({ testimonials }: TestimonialsSectionProps) {
  if (testimonials.length === 0) {
    return null;
  }

  return (
    <Section.Root>
      <Section.Container>
        <Section.Header align="center" eyebrow={text.testimonials.eyebrow} title={text.testimonials.title} />
        <Grid.Root cols={testimonials.length >= 4 ? 4 : 3}>
          {testimonials.map((testimonial) => (
            <Card.Testimonial
              key={testimonial.id}
              quote={testimonial.quote}
              customerName={testimonial.customerName}
              customerTitle={testimonial.customerTitle}
              company={testimonial.company}
              avatar={testimonial.avatar}
              rating={testimonial.rating}
              product={testimonial.product}
            />
          ))}
        </Grid.Root>
      </Section.Container>
    </Section.Root>
  );
}
