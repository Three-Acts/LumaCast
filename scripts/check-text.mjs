// Fails when words a visitor reads are written in code instead of src/text, and when a
// translation doesn't fit its original: an unknown file or key, or a missing {value} or <link>.
// Words that visitors never see can stay, with "not visitor text: <why>" in a comment above them.
// Also says how much of each language is still untranslated, which never fails.
// Usage: node scripts/check-text.mjs [language]   With one, lists every line it still needs.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isCount, textFolder } from "../src/content/text.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const problems = [];

// ---------------------------------------------------------------------------
// Words in code.
// ---------------------------------------------------------------------------
const hasWords = (value) => /\p{L}{2}/u.test(value);
const isSentence = (value) => /^\p{Lu}.*\s.*[.?!…]$/su.test(value.trim());
const readAttribute = /^(?:alt|title|placeholder|label|hint|description|eyebrow|lede|heading|message|summary|aria-(?:label|description|roledescription|valuetext))$/;
const literal = (node) => ts.isStringLiteralLike(node) ? node.text : ts.isTemplateExpression(node) ? [node.head, ...node.templateSpans.map((span) => span.literal)].map((part) => part.text).join(" ") : undefined;

/** Whether a value ends up on the page: `{saved ? "Saved" : "Save"}` or `label={…}`. */
function isShown(node) {
  let { parent } = node;
  while (ts.isParenthesizedExpression(parent) || (ts.isConditionalExpression(parent) && parent.condition !== node) || (ts.isBinaryExpression(parent) && parent.right === node)) [node, parent] = [parent, parent.parent];
  if (ts.isJsxAttribute(parent)) return readAttribute.test(parent.name.getText());
  return ts.isJsxExpression(parent) && (!ts.isJsxAttribute(parent.parent) || readAttribute.test(parent.parent.name.getText()));
}

function checkCode(file, code, firstLine = 1) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.TSX);
  const lines = code.split("\n");
  (function visit(node) {
    // Errors are for developers, and a type is not text.
    if (ts.isLiteralTypeNode(node) || (ts.isNewExpression(node) && /Error$/.test(node.expression.getText())) || (ts.isCallExpression(node) && /^(?:console|warn|this\.error)/.test(node.expression.getText()))) return;
    const value = ts.isJsxText(node) ? node.text : literal(node);
    if (value !== undefined && hasWords(value) && (ts.isJsxText(node) || isShown(node) || isSentence(value))) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      if (!lines.slice(Math.max(0, line - 1), line + 1).some((text) => /not visitor text/i.test(text)))
        problems.push(`${file}:${line + firstLine}  “${value.replace(/\s+/g, " ").trim().slice(0, 70)}”  put words in src/text`);
    }
    ts.forEachChild(node, visit);
  })(source);
}

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src"], { cwd: root, encoding: "utf8" })
  .split("\n").filter((file) => /\.(?:tsx?|astro)$/.test(file) && !file.startsWith("src/content/demo/") && existsSync(join(root, file)));
for (const file of files) {
  const code = readFileSync(join(root, file), "utf8");
  if (!file.endsWith(".astro")) { checkCode(file, code); continue; }
  const [front = ""] = /^---\n[\s\S]*?\n---/.exec(code) ?? [];
  checkCode(file, front.replaceAll("---", ""));
  // What follows is close enough to JSX to read as it. Scripts, styles and comments keep only their lines.
  const page = code.slice(front.length).replace(/<!doctype[^>]*>|<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?(?:<\/\1>|\/>)/gi, (part) => part.replace(/[^\n]/g, " "));
  checkCode(file, `<>${page}</>`, front.split("\n").length);
}

// ---------------------------------------------------------------------------
// The files in src/text.
// ---------------------------------------------------------------------------
const forms = new Set(["zero", "one", "two", "few", "many", "other"]);
/** The values and elements in a line: "{email}", "<link>". */
const slots = (line) => new Set(line.match(/\{\w+\}|<[a-z]\w*/g));

function checkText(file, text, original) {
  (function visit(own, first, path) {
    for (const [key, value] of Object.entries(own)) {
      const at = [...path, key].join(".");
      const say = (problem) => problems.push(`${file}  ${at}  ${problem}`);
      const line = first?.[key];
      if (typeof value !== "string" && (typeof value !== "object" || !value || Array.isArray(value))) say("must be text or a group of lines");
      else if (!original) { if (typeof value === "object") visit(value, undefined, [...path, key]); }
      else if (line === undefined || typeof line !== typeof value) say("is not in the original");
      else if (typeof value === "string") {
        const [wanted, found] = [slots(line), slots(value)];
        if (wanted.symmetricDifference(found).size) say(`needs exactly ${[...wanted].join(" ") || "no values"}`);
      } else if (isCount(line)) {
        const known = new Set(Object.values(line).flatMap((form) => [...slots(form)]));
        if (!isCount(value) || Object.keys(value).some((form) => !forms.has(form))) say(`takes the forms ${[...forms].join(", ")}, and always "other"`);
        else if (Object.values(value).some((form) => !slots(form).isSubsetOf(known))) say(`can only use ${[...known].join(" ")}`);
      } else visit(value, line, [...path, key]);
    }
  })(text, original, []);
}

const read = (...path) => JSON.parse(readFileSync(join(textFolder, ...path), "utf8"));
const entries = readdirSync(textFolder, { withFileTypes: true });
const originals = new Map(entries.filter((entry) => entry.isFile()).map(({ name }) => [name, read(name)]));
for (const [name, text] of originals) checkText(`src/text/${name}`, text);
for (const { name: language } of entries.filter((entry) => entry.isDirectory())) {
  if (Intl.getCanonicalLocales(language)[0] !== language) problems.push(`src/text/${language}  is not a language tag such as "fr" or "pt-BR"`);
  for (const name of readdirSync(join(textFolder, language))) {
    const file = `src/text/${language}/${name}`;
    if (originals.has(name)) checkText(file, read(language, name), originals.get(name));
    else problems.push(`${file}  has no original in src/text`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n✖ ${problems.length} problem(s) with the website's words. See docs/languages.md.`);
  process.exit(1);
}
console.log("✔ words: all in src/text, and every translation fits");

// ---------------------------------------------------------------------------
// What still shows the original.
// ---------------------------------------------------------------------------
/** The lines of a file that have no translation: `[["team.title", "The team"]]`. */
function untranslated(original, own = {}, path = []) {
  return Object.entries(original).flatMap(([key, line]) => {
    if (typeof line === "string") return line.trim() && !own[key]?.trim() ? [[[...path, key].join("."), line]] : [];
    if (isCount(line)) return own[key] ? [] : [[[...path, key].join("."), line.other]];
    return untranslated(line, own[key], [...path, key]);
  });
}

const [asked] = process.argv.slice(2);
const languages = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
for (const language of asked ? [asked] : languages) {
  const missing = [...originals].flatMap(([name, text]) => {
    const file = join(textFolder, language, name);
    const lines = untranslated(text, existsSync(file) ? read(language, name) : undefined);
    return lines.length ? [{ name, lines }] : [];
  });
  const count = missing.reduce((total, { lines }) => total + lines.length, 0);
  if (!count) console.log(`✔ ${language}: every line is translated`);
  else if (asked) console.log(missing.map(({ name, lines }) => [`src/text/${language}/${name}`, ...lines.map(([at, line]) => `  ${at}  “${line}”`)].join("\n")).join("\n"));
  else console.log(`  ${language}: ${count} lines in ${missing.length} files still show the original. List them: node scripts/check-text.mjs ${language}`);
}
