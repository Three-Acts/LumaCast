import { createElement, Fragment, type ReactNode } from "react";

/** Puts values into a line from `src/text`: `fill("Email {email}.", { email })`. */
export function fill(line: string, values: Readonly<Record<string, string | number>>): string {
  return line.replace(/\{(\w+)\}/g, (placeholder, name) => Object.hasOwn(values, name) ? String(values[name]) : placeholder);
}

/**
 * A line from `src/text` with elements in it:
 * `rich("Read the <terms>terms</terms>.", { terms: (words) => <a href="/terms">{words}</a> })`.
 * An element without words is written `<total/>`.
 */
export function rich(line: string, elements: Readonly<Record<string, (words: string) => ReactNode>>): ReactNode[] {
  // An odd entry is an element's name, and the one after it its words.
  const parts = line.split(/<(\w+)(?:\/>|>(.*?)<\/\1>)/s);
  return parts.flatMap((part, index): ReactNode[] => {
    if (index % 3 === 2) return [];
    if (index % 3 === 0) return part ? [part] : [];
    return [createElement(Fragment, { key: index }, elements[part]?.(parts[index + 1] ?? ""))];
  });
}
