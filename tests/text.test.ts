import assert from "node:assert/strict";
import test from "node:test";
import { validateConfiguredSubmission, validateSubmission, type FormDefinition } from "@three-acts/sdk/forms";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isTranslated, translate, translatedText } from "../src/content/text";
import { formatCount } from "../src/lib/format";
import { platformMessage } from "../src/lib/platform-message";
import { fill, rich } from "../src/lib/text";
import messages from "../src/text/messages.json";

const original = {
  title: "Your cart", empty: "Your cart is empty.", items: { one: "{count} item", other: "{count} items" }, help: { call: "Call {phone}", write: "Write to us" }
};

test("a line takes values, and keeps a placeholder nobody filled in", () => {
  assert.equal(fill("Email {email} about {order}, {email}.", { email: "a@b.example", order: 12 }), "Email a@b.example about 12, a@b.example.");
  assert.equal(fill("{missing} {constructor}", {}), "{missing} {constructor}");
});

test("elements sit wherever the sentence puts them", () => {
  const html = (line: string) => renderToStaticMarkup(createElement("p", null, rich(line, {
    terms: (words) => createElement("a", { href: "/terms" }, words), total: () => createElement("b", null, "$5")
  })));
  assert.equal(html("Read the <terms>terms</terms>. You pay <total/>."), '<p>Read the <a href="/terms">terms</a>. You pay <b>$5</b>.</p>');
  assert.equal(html("<total/> : lisez les <terms>conditions</terms>"), '<p><b>$5</b> : lisez les <a href="/terms">conditions</a></p>');
  assert.equal(html("1 < 2 and <b>bold</b>"), "<p>1 &lt; 2 and </p>", "an element the page doesn't know is left out, never written as HTML");
});

test("a count picks its own form", () => {
  assert.equal(formatCount(original.items, 1), "1 item");
  assert.equal(formatCount(original.items, 0), "0 items");
  assert.equal(formatCount({ other: "{count} in {place}" }, 1, { place: "stock" }), "1 in stock");
});

test("anything not translated keeps the original, line by line", () => {
  assert.deepEqual(translate(original, { title: "Votre panier", empty: "  ", help: { write: "Écrivez-nous" }, unknown: "x" }), {
    ...original, title: "Votre panier", help: { call: "Call {phone}", write: "Écrivez-nous" }
  });
  assert.deepEqual(translate(original, { title: { a: "b" }, help: "x" }), original, "a translation with another shape is ignored");
  const items = { one: "{count} artikuł", few: "{count} artykuły", many: "{count} artykułów", other: "{count} artykułu" };
  assert.deepEqual(translate(original, { items }).items, items, "a language brings its own forms");
  assert.deepEqual(translate(original, { items: { one: "{count} article" } }).items, original.items, "two languages never mix in one count");
});

test("a file counts as translated once every line is, also the ones that stay the same", () => {
  const french = { title: "Votre panier", empty: "Votre panier est vide.", items: { other: "{count} articles" }, help: { call: "Appelez le {phone}", write: "Écrivez-nous" } };
  assert.equal(isTranslated(original, french), true);
  assert.equal(isTranslated(original, { ...french, help: { call: "Appelez le {phone}" } }), false);
  assert.equal(isTranslated(original, { ...french, items: { one: "{count} article" } }), false);
  const { faq, about } = translatedText(["fr", "de"]);
  assert.deepEqual([faq, about], [["fr"], []]);
});

test("a message from the platform has the website's words, and any other shows as it came", () => {
  for (const [message, line] of Object.entries(messages)) assert.equal(platformMessage(message), line);
  const lines = { "name is required.": "Indiquez votre nom.", 'Only {quantity} left of "{product}".': "« {product} » : plus que {quantity}.", "{question} is required.": "Répondez à « {question} »." };
  assert.equal(platformMessage("name is required.", lines), "Indiquez votre nom.");
  assert.equal(platformMessage('Only 2 left of "Mug (blue)".', lines), "« Mug (blue) » : plus que 2.");
  assert.equal(platformMessage("Team size is required.", lines), "Répondez à « Team size ».");
  assert.equal(platformMessage("name isXrequired.", lines), "name isXrequired.");
});

test("every message that the SDK's own form checks give is listed", () => {
  const listed = Object.keys(messages).map((message) => message.replace(/\{\w+\}/g, "…"));
  const long = "x".repeat(6000);
  const definition: FormDefinition = {
    id: "custom-test", label: "Test", enabled: true, revision: "1", fields: [
      { key: "team", label: "Team", type: "text", required: true }, { key: "agree", label: "Agree", type: "boolean", required: true },
      { key: "size", label: "Size", type: "select", required: false, options: [{ value: "s", label: "Small" }] }, { key: "reply", label: "Reply", type: "email", required: false }
    ]
  } as FormDefinition;
  const send = (fields: Record<string, string | boolean>) => validateConfiguredSubmission(definition, { form: "custom-test", revision: "1", email: "a@b.example", fields } as never);
  const results = [
    validateSubmission({ form: "contact" }), validateSubmission({ form: "inquiry", email: "a@b.example", name: long, message: long, company: long, phone: long }),
    send({}), send({ team: "x", agree: false, size: "xl", reply: "nobody" }), send({ team: long, agree: true })
  ];
  const found = results.flatMap((result) => result.ok ? [] : Object.values(result.errors));
  assert.ok(found.length >= 12, `only ${found.length} messages`);
  for (const message of found) {
    const line = message!.replace(/^(?:Team|Agree|Size|Reply)\b/, "…").replace(/\d+/g, "…");
    assert.ok(listed.includes(line), `src/text/messages.json has no “${message}”`);
  }
});
