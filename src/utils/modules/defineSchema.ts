/**
 * Narrows an inferred type to its literal form (like `as const`).
 *
 * Mirrors `Narrow` from json-schema-to-ts. It is defined locally because that
 * type is only reachable through a deep directory import
 * (`json-schema-to-ts/lib/types/type-utils`), which ends up in our emitted
 * declarations. Under `moduleResolution: node16/nodenext` that import cannot
 * be resolved, `Narrow` degrades to `any`, and parser output types collapse
 * to `unknown` (#947).
 */
export type Narrow<INPUT> =
  INPUT extends Promise<infer AWAITED>
    ? Promise<Narrow<AWAITED>>
    : INPUT extends (...args: infer ARGS) => infer RETURN
      ? (...args: Narrow<ARGS>) => Narrow<RETURN>
      : INPUT extends []
        ? []
        : INPUT extends object
          ? { [KEY in keyof INPUT]: Narrow<INPUT[KEY]> }
          : INPUT extends string | number | boolean | bigint
            ? INPUT
            : never;

/**
 * `S` with `additionalProperties` set to the literal `false`. This mirrors what
 * `defineSchema` does at runtime, so inferred output types have no
 * `[x: string]: unknown` index signature and typos in property names
 * are reported (#998).
 */
export type WithoutAdditionalProperties<S> = {
  [KEY in keyof S | "additionalProperties"]: KEY extends "additionalProperties"
    ? false
    : KEY extends keyof S
      ? S[KEY]
      : never;
};

export function defineSchema<T>(
  obj: Narrow<T>
): WithoutAdditionalProperties<Narrow<T>> {
  (obj as any).additionalProperties = false;
  return obj as WithoutAdditionalProperties<Narrow<T>>;
}
