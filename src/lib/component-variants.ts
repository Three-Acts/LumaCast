type VariantDefinitions = Record<string, Record<string, readonly string[]>>;

type VariantProps<V extends VariantDefinitions> = {
  [K in keyof V]?: Extract<keyof V[K], string>;
} & { className?: string };

/** Compose classes in the order base, selected variants, and caller override. */
export function cv<V extends VariantDefinitions>(config: {
  base?: string | string[];
  variants?: V;
  defaultVariants?: { [K in keyof V]?: keyof V[K] };
}) {
  return (props: VariantProps<V> = {}) => {
    const classes = typeof config.base === "string" ? [config.base] : [...(config.base ?? [])];
    const variants = config.variants;
    if (variants) {
      for (const group of Object.keys(variants)) {
        const key = props[group] ?? config.defaultVariants?.[group];
        if (typeof key === "string") classes.push(...(variants[group][key] ?? []));
      }
    }
    if (props.className) classes.push(props.className);
    return classes.filter(Boolean).join(" ");
  };
}
