// The draft preview reads this file directly in Node, which needs the import attribute.
import text from "../../text/faq.json" with { type: "json" };

/** The `faqs` collection's `topic` select options, in registry-declared order (`packages/cms-schema/src/registry.ts`). */
export const FAQ_TOPICS = [
  { value: "general", label: text.topics.general },
  { value: "orders", label: text.topics.orders },
  { value: "shipping", label: text.topics.shipping },
  { value: "returns", label: text.topics.returns },
  { value: "products", label: text.topics.products },
  { value: "account", label: text.topics.account }
];

export function topicAnchor(topic: string): string {
  return `topic-${topic}`;
}
