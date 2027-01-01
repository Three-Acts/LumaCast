// Fails when source uses a value that isn't a design token from the active Astro source directory’s theme.css:
// arbitrary values (`p-[30px]`), Tailwind's default numeric scales (`mt-4`, `z-40`,
// `opacity-60`, `bg-ink/10`), removed defaults (`text-sm`, `max-w-3xl`, `sm:`), and
// classes that compile to nothing (typos such as `gap-xxs`).
// Usage: node scripts/check-design-tokens.mjs [files…]   (defaults to every tracked file in src/)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2).map((f) => path.relative(root, path.resolve(f)));
const files = (args.length ? args : execFileSync("git", ["ls-files", "src"], { cwd: root, encoding: "utf8" }).split("\n"))
  .filter((f) => /\.(tsx|ts|astro|css)$/.test(f) && !f.endsWith(".d.ts") && !["src/theme.css", "src/luma/theme.css"].includes(f) &&
    // Server code. A provider's field names can look like classes.
    !f.startsWith("src/payments/"));

// ---------------------------------------------------------------------------
// Rules for a single utility (variants already stripped).
// ---------------------------------------------------------------------------
const SPACING = "-?(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|right|bottom|left|start|end|scroll-[mp][xytrblse]?|indent|translate-[xy])";
const SIZING = "(?:w|h|size|min-w|min-h|max-w|max-h|basis)";
const KEYWORDS = "(?:0|px|auto|full|fit|min|max|screen|svh|dvh|lvh|none)";
const RULES = [
  [/\[[^\]]*\d/, "arbitrary value — add a token to theme.css"],
  [new RegExp(`^(?:${SPACING}|${SIZING})-(?!${KEYWORDS}$)[0-9./]+$`), "numeric scale value — use a spacing/size token (xs, md, 2xl …)"],
  [/^max-w-(?:3xs|2xs|xs|sm|md|lg|xl|\dxl)$/, "max-w-* takes a container token (narrow, measure, article, wide, content)"],
  [/^-?(?:z|opacity|duration|delay|scale|leading|stroke|underline-offset|decoration|outline|ring|ring-offset|divide-[xy]|border(?:-[xytrblse])?)-\d/, "bare number — use the named token"],
  [/^[a-z-]+\/\d/, "opacity modifier — use a palette colour (e.g. bg-block)"],
  [/^text-(?:xs|sm|base|lg|xl|\dxl)$/, "default type size — use the type scale (small, body, lede, h3, h2, display)"],
  [/^font-(?:thin|extralight|light|semibold|bold|extrabold|black)$/, "only font-normal and font-medium exist"],
  [/^shadow(?:-[a-z]+)?$/, "no shadows in this design"],
  [/^rounded(?!(?:-[trblse]{1,2})?-(?:control|card|media)$)/, "use rounded-control, rounded-card or rounded-media"],
  [/^aspect-(?:square|auto|\d)/, "use an aspect token (tile, media, card, tall, hero, video)"]
];
const splitVariants = (raw) => {
  let depth = 0, last = 0;
  for (let i = 0; i < raw.length; i++) {
    if ("[(".includes(raw[i])) depth++;
    else if ("])".includes(raw[i])) depth--;
    else if (raw[i] === ":" && depth === 0) last = i + 1;
  }
  return { util: raw.slice(last).replace(/^!|!$/g, ""), variants: raw.slice(0, last) };
};

// ---------------------------------------------------------------------------
// String extraction — real string literals only (no comments, no JSX text).
// ---------------------------------------------------------------------------
function collectStrings(code, kind, offset, out) {
  const sf = ts.createSourceFile("x." + (kind === ts.ScriptKind.TS ? "ts" : "tsx"), code, ts.ScriptTarget.Latest, true, kind);
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      out.push([node.text, offset + node.getStart(sf)]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

function astroStrings(text) {
  const out = [];
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  let start = 0;
  if (fm) {
    collectStrings(fm[1], ts.ScriptKind.TS, 4, out);
    start = fm[0].length;
  }
  // Blank out comments, <script> and <style> so their contents aren't read as markup.
  const tpl = text.slice(start).replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, (m) => m.replace(/[^\n]/g, " "));
  for (let i = 0; i < tpl.length; i++) {
    const ch = tpl[i];
    if (ch === "{") {
      // Balanced {expression}: parse it as TSX (expressions may contain markup).
      let depth = 0, j = i, q = null;
      for (; j < tpl.length; j++) {
        const c = tpl[j];
        if (q) { if (c === "\\") j++; else if (c === q) q = null; continue; }
        if (c === '"' || c === "'" || c === "`") q = c;
        else if (c === "{") depth++;
        else if (c === "}" && --depth === 0) break;
      }
      collectStrings(`(${tpl.slice(i + 1, j)})`, ts.ScriptKind.TSX, start + i, out);
      i = j;
    } else if (ch === "=" && /[\w:@.-]$/.test(tpl.slice(0, i)) && (tpl[i + 1] === '"' || tpl[i + 1] === "'")) {
      // Plain attribute value: class="…"
      const end = tpl.indexOf(tpl[i + 1], i + 2);
      out.push([tpl.slice(i + 2, end), start + i + 2]);
      i = end;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Check every file.
// ---------------------------------------------------------------------------
const problems = [];
const report = (file, line, token, msg) => problems.push({ file, line, token, msg });
const classStrings = []; // { file, line, tokens } — for the compile check
const tokenShape = /^[!-]?[a-z0-9@[\]().:/_%#&>+*=,-]+$/;

for (const file of files) {
  const text = fs.readFileSync(path.join(root, file), "utf8");
  const lineOf = (i) => text.slice(0, i).split("\n").length;
  if (file.endsWith(".css")) {
    const noComments = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    for (const m of noComments.matchAll(/(?<![\w-])\d*\.?\d+(?:px|rem|em)\b/g)) report(file, lineOf(m.index), m[0], "raw CSS length — use a theme.css variable");
    continue;
  }
  const strings = file.endsWith(".astro") ? astroStrings(text) : [];
  if (!file.endsWith(".astro")) collectStrings(text, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS, 0, strings);
  for (const [value, index] of strings) {
    const tokens = value.split(/\s+/).filter(Boolean);
    if (!tokens.length || !tokens.every((t) => tokenShape.test(t))) continue;
    const line = lineOf(index);
    classStrings.push({ file, line, tokens });
    for (const raw of tokens) {
      const { util, variants } = splitVariants(raw);
      if (/(?:^|:)(?:sm|md|lg|xl|2xl):$/.test(variants)) report(file, line, raw, "default breakpoint — use min-portrait/min-landscape/tablet/desktop");
      const rule = RULES.find(([re]) => re.test(util));
      if (rule) report(file, line, raw, rule[1]);
    }
  }
}

// Classes that compile to nothing (removed defaults, typos).
const require = createRequire(path.join(root, "package.json"));
const { compile } = await import(require.resolve("@tailwindcss/node"));
const compiler = await compile(fs.readFileSync(path.join(root, "src/styles.css"), "utf8"), { base: path.join(root, "src"), onDependency() {} });
const cache = new Map();
// build() accumulates candidates, so test each class by finding its own selector in the output.
const works = (t) => {
  if (!cache.has(t)) {
    const selector = ("." + t.replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cache.set(t, /[a-z]/.test(t) && new RegExp(selector + "(?![\\w-]|\\\\)").test(compiler.build([t])));
  }
  return cache.get(t);
};
const MARKERS = /^(?:group|peer)(?:\/[a-z-]+)?$/;
const looksLikeUtility = (t) => t.includes(":") || /^[!-]?[a-z][a-z0-9]*(?:-[a-z0-9.]+)+$/.test(t);
for (const { file, line, tokens } of classStrings) {
  // A class list has at least one real utility and is mostly utility-shaped (skips ids, keys, prose).
  if (!tokens.some(works) || tokens.filter((t) => works(t) || looksLikeUtility(t)).length * 2 < tokens.length) continue;
  for (const t of tokens) {
    if (MARKERS.test(t) || works(t) || problems.some((p) => p.file === file && p.line === line && p.token === t)) continue;
    report(file, line, t, "generates no CSS — not a token (typo, or a removed Tailwind default)");
  }
}

if (problems.length) {
  for (const p of problems) console.error(`${p.file}:${p.line}  ${p.token}  ${p.msg}`);
  console.error(`\n✖ ${problems.length} design-token violation(s). Use the tokens in src/theme.css.`);
  process.exit(1);
}
console.log("✔ design tokens: no violations");
