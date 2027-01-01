import { Grid } from "../layout/grid";
import { Section } from "../layout/section";
import { Stat } from "../ui/stat";
import text from "../../text/home.json";

/** The trust-metric stat row directly under the hero, Thinkwise-style. */
export function StatSection() {
  return (
    <Section.Root className="pt-0 min-landscape:pt-0">
      <Section.Container>
        <Grid.Root cols={4} as="dl">
          {Object.entries(text.stats).map(([key, stat]) => (
            <Stat.Root key={key} value={stat.value} label={stat.label} description={stat.description} />
          ))}
        </Grid.Root>
      </Section.Container>
    </Section.Root>
  );
}
