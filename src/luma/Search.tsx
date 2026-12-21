import { useEffect, useRef, useState } from "react";
import type { Guide } from "./model";

type Result = Pick<Guide, "title" | "section" | "slug"> & { text: string };

export default function Search() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [guides, setGuides] = useState<Result[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  const [selected, select] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const button = document.querySelector<HTMLButtonElement>(".open-search")!;
    const el = dialog.current!;
    let loaded = false;
    function open() {
      if (el.open) return;
      setQuery("");
      select(0);
      el.showModal();
      el.querySelector("input")!.focus();
      if (!loaded) {
        setError(false);
        fetch("/search.json")
          .then((response) => {
            if (!response.ok) throw new Error();
            return response.json();
          })
          .then((data) => {
            setGuides(data);
            loaded = true;
          })
          .catch(() => setError(true));
      }
    }
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        open();
      }
    }
    button.addEventListener("click", open);
    document.addEventListener("keydown", shortcut);
    return () => {
      button.removeEventListener("click", open);
      document.removeEventListener("keydown", shortcut);
    };
  }, []);
  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = guides
    .filter((g) =>
      words.every((word) => (g.section + " " + g.title + " " + g.text).toLowerCase().includes(word)),
    )
    .sort((a, b) => score(b) - score(a));
  function score(g: Result) {
    return words.filter((w) => g.title.toLowerCase().includes(w)).length;
  }
  useEffect(() => {
    results.current?.children[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected, query]);
  return (
    <dialog
      aria-label="Search documentation"
      ref={dialog}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current?.close();
      }}
    >
      <div className="search-box">
        <div>
          <input
            type="search"
            aria-label="Search docs"
            placeholder="Search docs"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              select(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                dialog.current?.close();
                return;
              }
              if (!matches.length) return;
              if (e.key === "Enter") results.current?.querySelectorAll("a")[selected]?.click();
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                select((selected + matches.length + (e.key === "ArrowUp" ? -1 : 1)) % matches.length);
              }
            }}
          />
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p role="status">
          {error
            ? "Couldn’t load search. Reopen to retry or browse All topics."
            : !guides.length
              ? "Loading guides…"
              : matches.length
                ? matches.length + (matches.length === 1 ? " guide" : " guides")
                : "No matches. Try a shorter phrase."}
        </p>
        <div ref={results} className="results">
          {matches.map((g, i) => {
            const start = Math.max(0, g.text.toLowerCase().indexOf(words[0] || "") - 45);
            return (
              <a key={g.slug} href={"/docs/" + g.slug} aria-current={selected === i}>
                {g.section} / {g.title}
                <small>
                  {start > 0 ? "…" : ""}
                  {g.text.slice(start, start + 145)}…
                </small>
              </a>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
