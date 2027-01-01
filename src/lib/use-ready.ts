import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type RefObject } from "react";

const noChanges = () => () => undefined;

/** False in the built HTML and until the island has hydrated. */
export function useReady() {
  return useSyncExternalStore(noChanges, () => true, () => false);
}

/**
 * Wires up a server-rendered form. `ready` is false in the HTML and until the
 * island has hydrated: a form keeps its submit button disabled until then, so
 * the browser can never send the fields itself, in the address or otherwise.
 *
 * `restore` receives anything typed before then. React would otherwise replace
 * it with the empty starting state.
 */
export function useReadyForm(restore: (value: (name: string) => string, checked: (name: string) => boolean) => void) {
  const form = useRef<HTMLFormElement>(null);
  const [restoreTyped] = useState(() => restore);
  const ready = useReady();

  // A layout effect reads the fields before the ready render writes to them.
  useLayoutEffect(() => {
    const field = (name: string) => form.current?.elements.namedItem(name) as HTMLInputElement | null;
    restoreTyped((name) => field(name)?.value ?? "", (name) => field(name)?.checked ?? false);
  }, [restoreTyped]);

  return { form, ready };
}

type FieldErrors = Readonly<Record<string, string>>;

/**
 * The errors still to correct after a submit, by field name. The keyboard moves to the
 * first one, and each goes away once its field is edited. Pass the same object until the next submit.
 * `together` names the field whose error goes too, as a repeated password's does when the first is edited.
 */
export function useFieldErrors(form: RefObject<HTMLFormElement | null>, found: FieldErrors, together: FieldErrors = {}) {
  const [edited, setEdited] = useState({ found, names: [] as string[] });
  const names = edited.found === found ? edited.names : [];

  useEffect(() => {
    if (Object.keys(found).length) form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [form, found]);

  return {
    errors: Object.fromEntries(Object.entries(found).filter(([name]) => !names.includes(name))) as FieldErrors,
    onEdit(event: FormEvent<HTMLFormElement>) {
      const { name } = event.target as HTMLInputElement;
      const cleared = [name, together[name]].filter((field) => found[field]);
      if (cleared.length) setEdited({ found, names: [...names, ...cleared] });
    }
  };
}

/** The fields the browser finds empty or wrong, each with the website's own words for it. */
export function invalidFields(form: HTMLFormElement, words: FieldErrors): FieldErrors {
  return Object.fromEntries(Object.entries(words).filter(([name]) => {
    const field = form.elements.namedItem(name);
    return field instanceof HTMLInputElement && !field.validity.valid;
  }));
}
