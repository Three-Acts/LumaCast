import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/** The website's own words: a file for each page, and the same files again in a folder for each other language. See docs/languages.md. */
export const textFolder = fileURLToPath(new URL("../text/", import.meta.url));

export type Text = { [key: string]: string | Text };

const words = (value: Text[string] | undefined) => typeof value === "string" && value.trim() !== "";
/** The forms a line takes for a count, such as "one" and "other". Each language has its own set. */
export const isCount = (value: Text) => words(value.other);

/** The original with everything that has been translated in its place. */
export function translate(original: Text, translation: Text): Text {
  return Object.fromEntries(Object.entries(original).map(([key, value]) => {
    const own = translation[key];
    if (typeof value === "string") return [key, typeof own === "string" && words(own) ? own : value];
    if (typeof own !== "object") return [key, value];
    return [key, isCount(value) ? (isCount(own) ? own : value) : translate(value, own)];
  }));
}

/** Whether every line of the original has a translation, including the ones that stay the same. A blank line is optional, and unused. */
export function isTranslated(original: Text, translation: Text): boolean {
  return Object.entries(original).every(([key, value]) => {
    const own = translation[key];
    if (typeof value === "string") return !words(value) || words(own);
    return typeof own === "object" && (isCount(value) ? isCount(own) : isTranslated(value, own));
  });
}

const read = (...path: string[]): Text => JSON.parse(readFileSync(join(textFolder, ...path), "utf8"));
const filesIn = (...path: string[]) => {
  try {
    return readdirSync(join(textFolder, ...path)).filter((name) => name.endsWith(".json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
};

/** The languages each file has been translated into completely: `{ about: ["fr"] }`. */
export function translatedText(languages: readonly string[]): Record<string, string[]> {
  return Object.fromEntries(filesIn().map((name) => [
    basename(name, ".json"),
    languages.filter((language) => filesIn(language).includes(name) && isTranslated(read(name), read(language, name)))
  ]));
}

/** Gives a build the words of its own language, so pages import one file and visitors only download the words they read. */
export function textIn(language: string): Plugin {
  return {
    name: "three-acts-text",
    enforce: "pre",
    load(id) {
      const [file] = id.split("?", 1);
      const name = basename(file);
      if (!language || file !== join(textFolder, name) || !filesIn(language).includes(name)) return null;
      this.addWatchFile(join(textFolder, language, name));
      return JSON.stringify(translate(read(name), read(language, name)));
    }
  };
}
