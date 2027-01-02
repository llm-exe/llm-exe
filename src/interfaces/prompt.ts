export type TextPromptType = "text";
export type ChatPromptType = "chat";
export type PromptType = TextPromptType | ChatPromptType;

export type PromptHelper = { name: string; handler: (args: any) => any };
export type PromptPartial = { name: string; template: string };
export type ValidateInputMode = false | "strict" | "warn";
export interface PromptTemplateOptions {
  partials?: PromptPartial[];
  helpers?: PromptHelper[];
  /**
   * When `true`, `{{var}}` inserts values as-is instead of HTML-escaping them
   * (Handlebars' `noEscape` compile option). Defaults to `false`, so
   * `"What's"` renders as `"What&#x27;s"` unless you opt in or use `{{{var}}}`.
   */
  noEscape?: boolean;
}

export interface PromptOptions extends PromptTemplateOptions {
  preFilters?: ((prompt: string) => string)[];
  postFilters?: ((prompt: string) => string)[];
  replaceTemplateString?: (...args: any[]) => string;
  /**
   * Controls whether `format()` preflights input against the variables
   * referenced by the prompt's templates. See `validate(input)`.
   *
   * - `false` (default): no preflight; rendering proceeds.
   * - `"strict"`: throw `LlmExeError("prompt.missing_template_variable")` before rendering.
   * - `"warn"`: emit a Node warning via `process.emitWarning` and continue rendering.
   */
  validateInput?: ValidateInputMode;
}

export interface ChatPromptOptions extends PromptOptions {
  allowUnsafeUserTemplate?: boolean;
  /**
   * When `false`, `assistant` messages are sent as written instead of being
   * rendered as templates, so a replayed model reply that contains `{{...}}`
   * is not changed. Defaults to `true`.
   */
  allowUnsafeAssistantTemplate?: boolean;
}
