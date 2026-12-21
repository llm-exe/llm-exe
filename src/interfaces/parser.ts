import { JSONSchema } from "json-schema-to-ts";

export type CreateParserType =
  | "json"
  | "string"
  | "boolean"
  | "number"
  | "stringExtract"
  | "listToArray"
  | "listToJson"
  | "listToKeyValue"
  | "replaceStringTemplate"
  | "markdownCodeBlocks"
  | "markdownCodeBlock";

export interface ParserSchemaOptions<
  S extends JSONSchema | undefined = undefined,
> {
  schema?: S;
  /**
   * Controls schema enforcement when `schema` is provided. Validation —
   * including `required` fields and type/constraint checks — is **on by
   * default** whenever a schema is set; invalid or incomplete input throws a
   * `parser.schema_validation_failed` error.
   *
   * Set `validateSchema: false` to opt out into the legacy filter/default-only
   * behavior: defaults are applied, but `required` fields and constraints are
   * NOT checked. Has no effect when no schema is set.
   *
   * With `validateSchema: false` the result is not guaranteed to match the
   * type inferred from the schema (`FromSchema<S>`), even though the static
   * type stays the same. A value of the wrong type or outside an `enum` can
   * come back, and a missing `required` key with no `default` is left out.
   * How unknown keys and mistyped values are handled differs per parser: see
   * the parser's `parse` documentation. Only opt out if you validate the
   * result yourself.
   *
   * @default true (when `schema` is provided)
   */
  validateSchema?: boolean;
}

export type JsonParserMatch = "exact" | "extract";

export interface JsonParserOptions<S extends JSONSchema | undefined = undefined>
  extends ParserSchemaOptions<S> {
  match?: JsonParserMatch;
}

export interface ListToJsonParserOptions<
  S extends JSONSchema | undefined = undefined,
> extends ParserSchemaOptions<S> {
  keyTransform?: "camelCase" | "preserve";
}

/**
 * @deprecated Use `ParserSchemaOptions` instead. Kept for the schema-bearing
 * BaseParserWithJson constructor; not part of any v3 public surface.
 */
export type BaseParserOptionsWithSchema<
  S extends JSONSchema | undefined = undefined,
> = ParserSchemaOptions<S>;
