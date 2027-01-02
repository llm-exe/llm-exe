---
title: "Parse LLM Output into JSON, Lists, and Booleans | llm-exe"
description: "Reference for llm-exe's built-in parsers: JSON, number, boolean, lists, markdown code blocks, and more. Turn raw LLM responses into typed TypeScript data."
---

# Default Included Parsers

[[toc]]

::: tip `match` defaults differ between parsers
Several parsers take a `match` option, and their defaults are not the same. Check this table before you copy options from one parser to another.

| Parser | Default `match` | Other values | Text around the value, e.g. `"Yes."` or `"The answer is 42."` |
| --- | --- | --- | --- |
| [`number`](#number-parser) | `"extract"` | `"exact"` | Accepted by default |
| [`boolean`](#boolean-parser) | `"exact"` | `"extract"` | Throws by default. Pass `{ match: "extract" }` |
| [`json`](#json) | `"exact"` | `"extract"` | Throws by default. Pass `{ match: "extract" }` |
| [`stringExtract`](#string-extractor-parser) | `"word"` | `"substring"`, `"exact"` | Accepted when the enum value appears as a whole word |
:::

## String Parser

`string`
The default parser. Doesn't really parse, it passes through the string response with no modification.
Returns: string

```ts
const parser = createParser("string");
```

::: code-group

```[Output]
This is an example input message.
```

```[Response]
This is an example input message.
```

:::

Because nothing is checked, a cut-off, filtered or refused reply looks like a success. See [Detecting incomplete replies](/parser/custom#detecting-incomplete-replies).

## Number Parser

`number`
Extracts exactly one number from the LLM response.
Returns: number

```ts
const parser = createParser("number");
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `match` | `"extract" \| "exact"` | `"extract"` | `"extract"` finds one numeric token in the response. `"exact"` requires the entire trimmed response to be one numeric token. |

::: code-group

```[Output]
42
```

```[Response]
The answer is 42.
```

:::

The parser throws an `LlmExeError` (code `parser.parse_failed`) instead of guessing. In the default `"extract"` mode:

- No number found (`"I don't know"`): `No numeric value found in input.` with `context.reason: "no_numeric_value"`.
- More than one number (`"Between 3 and 5"`, or a comma list like `"1,2,3"` or `"1, 2, 3"`): `Multiple numeric values found in input.` with `context.reason: "ambiguous_number"` and `context.matchCount`.
- The only number has a unit or another dot attached (`"2.5GB"`, `"10ms"`, `"4.0.1"`): `No numeric value found in input.` with `context.reason: "no_numeric_value"`. The parser never returns part of the number, such as `2` for `"2.5GB"`. A unit after a space (`"2.5 GB"`) parses normally.

In `"exact"` mode, any response that isn't a single bare number throws `Input is not an exact numeric value.` The reason is `"not_exact"` (with `context.matchCount`) when the response contains a number, and `"no_numeric_value"` when it doesn't. When exactly one number is surrounded by text (`"5 dollars"`), the message and `context.resolution` also suggest switching to `"extract"`.

In both modes, an empty or whitespace-only response throws `No numeric value found in input.` with `context.reason: "empty_input"`.

Thousands separators are understood: `"1,234"` parses to `1234`. If you expect several numbers, use [`listToArray`](#list-to-array) or [`json`](#json) instead.

## Boolean Parser

`boolean`
Parses a boolean value from the LLM response. Recognizes the literals `true`/`false`, `yes`/`no`, `y`/`n`, and `1`/`0` (case-insensitive).
Returns: boolean

::: warning Default is `match: "exact"`
Unlike the number parser (which defaults to `"extract"`), the boolean parser requires the **entire trimmed response** to be one literal by default. A response like `"Yes."` or `"No, it isn't"` throws `Input is not an exact boolean value.` with `context.reason: "not_exact"`, and when extract mode would find exactly one value, the message and `context.resolution` suggest it. Single letters and digits alone (`"Step 0 failed"`) don't trigger the hint and still throw `No boolean value found in input.` Pass `{ match: "extract" }` to find the boolean inside surrounding text.

In `"extract"` mode, single letters and digits count as tokens too, so `"Yes, I found 0 issues"` contains both a truthy and a falsy token and throws rather than guessing. If only one such token is present, it is returned even when it isn't meant as an answer: `"Option 1 is better"` returns `true` and `"Step 0 failed"` returns `false`. A letter or digit joined to a word by a hyphen, slash, apostrophe or `.` is part of that word, so `"n/a"`, `"y-axis"` and `"1.5"` contain no token. Ask the model for a bare yes/no answer when you can, and prefer the default `"exact"` mode for that.
:::

```ts
const parser = createParser("boolean");
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `match` | `"exact" \| "extract"` | `"exact"` | `"exact"` requires the entire trimmed response to be one boolean literal. `"extract"` finds one boolean literal in surrounding text. |

See a complete recipe using this parser: [Get a Yes/No Decision from an LLM](/examples/bots/yes-no).

::: code-group

```[Output]
true
```

```[Response]
yes
```

:::

## String Extractor Parser

`stringExtract`
Use this parser to ensure the response is one of many specific strings you define. This parser does not return the LLM's actual response, but works through the `enum` you provide and looks for a match. When it finds one, it returns the `enum` value, ensuring the response is exactly as expected.

Returns: the union of your `enum` values (for example `"stop" | "go forward" | "turn left" | "turn right"`)

The return type is inferred from the `enum` array you pass inline, so no `as const` is needed. If you pass a variable typed as `string[]`, the return type widens to `string`.

> **Example Prompt:** <br>You need to reply with one of four options. Either stop, go forward, turn left, turn right.

```ts
const parser = createParser("stringExtract", {
  enum: ["stop", "go forward", "turn left", "turn right"],
});
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enum` | `string[]` | `[]` | The list of allowed values to match against. |
| `ignoreCase` | `boolean` | `true` | When `true`, matching is case-insensitive. |
| `match` | `"word" \| "substring" \| "exact"` | `"word"` | `"word"` matches enum values on word boundaries. `"substring"` uses contains matching. `"exact"` requires the entire trimmed response to equal one enum value. |

::: code-group

```[Output]
go forward
```

```[Response]
Go Forward.
```

:::

**When it throws.** The parser returns exactly one enum value or throws an `LlmExeError` with code `parser.parse_failed`:

| Situation | Error message | `context.reason` |
| --- | --- | --- |
| More than one enum value appears (for example `"stop, then turn left"`) | `Multiple enum values found in input.` | `ambiguous_enum_match` |
| No enum value appears, or the response is empty | `No matching enum value found in input.` | `no_enum_match` / `empty_input` |
| `enum` is empty or missing | `No enum values configured.` | `no_enum_values` |

LLMs sometimes hedge ("stop, or maybe turn left"), so handle the error with `try/catch` or an `onError` hook, or tighten the prompt and use `match: "exact"`:

```ts
import { isLlmExeError } from "llm-exe";

try {
  const direction = parser.parse("stop, or maybe turn left");
} catch (error) {
  if (isLlmExeError(error) && error.code === "parser.parse_failed") {
    // ask again, or fall back to a default
  }
}
```

## List to Array

`listToArray`
Converts a list (separated by \n) to an array of strings.
Returns: string[]

> **Example Prompt:** <br>You need to reply with a list of test cases that should be written for the code I included below. You must reply in an unordered list.

```ts
const parser = createParser("listToArray");
```

::: code-group

```[Output]
[
 "Should return the default name if the function argument is null or undefined",
 "Should return function's name if function has a name property",
 "Should return the correct name if function is bound to an object",
 "Should return the correct name if function is anonymous",
 "Should return the correct name if the function's source has additional space",
 "Should return empty string if function has no applicable name.",
]
```

```[Response]
- Should return the default name if the function argument is null or undefined
- Should return function's name if function has a name property
- Should return the correct name if function is bound to an object
- Should return the correct name if function is anonymous
- Should return the correct name if the function's source has additional space
- Should return empty string if function has no applicable name.
```

:::

**When it throws.** Either every non-empty line has a list marker or none do, and a single line needs one. Otherwise the parser throws an `LlmExeError` with code `parser.parse_failed` instead of guessing:

| Situation | Error message | `context.reason` |
| --- | --- | --- |
| Some lines have a list marker and some don't, such as an intro line before the list (`"Here are your items:\n- eggs\n- milk"`) | `Mixed marked and unmarked list items found.` | `mixed_list_markers` |
| A single line with no list marker | `Input is not list-like.` | `not_list_like` |
| The response is empty | `No list items found in input.` | `empty_input` |

LLMs often add an intro line, so ask for the list only, for example: "Reply with only the list. Do not add an introduction or closing text."

## List to Key/Value[]

`listToKeyValue`
Converts a list of `key: value` pairs (separated by newlines) to an array of key/value objects. Each line is split at the first colon; duplicate keys are preserved because the output is an ordered array.
Returns `Array<{ key: string; value: string; }>`

```ts
const parser = createParser("listToKeyValue");
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `keyTransform` | `"preserve" \| "camelCase"` | `"preserve"` | How to transform keys. `"preserve"` returns keys exactly as written (trimmed). `"camelCase"` converts keys like "First Name" to "firstName", matching [`listToJson`](#list-to-json)'s key normalization. |

::: code-group

```[Output]
[{
    "key": "Getting Started",
    "value": "To get started, we need to..."
},{
    "key": "Setting Up Your Account",
    "value": "To set up your account, you need to..."
}]
```

```[Response]
Getting Started: To get started, we need to...
Setting Up Your Account: To set up your account, you need to...
```

:::

## Markdown Code Block

`markdownCodeBlock`
Extracts the code block from the LLM response, including the language identifier. The response must contain exactly one code block: none throws `No markdown code block found.` (`context.reason: "no_code_block"`), and more than one throws `Multiple markdown code blocks found.` (`context.reason: "multiple_code_blocks"`). For extracting all code blocks, see [`markdownCodeBlocks`](#markdown-code-blocks) below.

Both markdown parsers read CommonMark fenced code blocks: fences of three or more backticks or tildes, with `language` set to the first word of the info string (`c++`, or `js` for `js title="a.js"`). A longer fence (four backticks) can wrap a block that itself contains a three-backtick fence. An opening fence with no closing fence throws `Malformed markdown code block.`
Returns: `{ code: string; language: string; }`

```ts
const parser = createParser("markdownCodeBlock");
```

::: code-group

```[Output]
{
    "code": "function add(a: number, b: number){\n    return a + b;\n}\n",
    "language": "typescript"
}
```

````[Response]
Below is the generated code:

```typescript
function add(a: number, b: number){
    return a + b;
}
```
````

:::

## Markdown Code Blocks

`markdownCodeBlocks`
Extracts **all** code blocks from the LLM response, returning them as an array in source order, or `[]` when there are none. Use this when the response may contain multiple code blocks. For a response with exactly one code block, see [`markdownCodeBlock`](#markdown-code-block) above.
Returns: `Array<{ code: string; language: string; }>`

```ts
const parser = createParser("markdownCodeBlocks");
```

::: code-group

```[Output]
[{
    "code": "function add(a: number, b: number){\n    return a + b;\n}\n",
    "language": "typescript"
},
{
    "code": "function subtract(a: number, b: number){\n    return a - b;\n}\n",
    "language": "typescript"
}]
```

````[Response]
Below is the generated code:

```typescript
function add(a: number, b: number){
    return a + b;
}
```

And the next:

```typescript
function subtract(a: number, b: number){
    return a - b;
}
```
````

:::

## Replace String Template

`replaceStringTemplate`
Runs Handlebars substitution on the LLM's output, using the executor's input attributes as template data. This lets the LLM return a template string that gets filled in with the original input variables before being returned to the caller.

Returns: string

```ts
const parser = createParser("replaceStringTemplate");
```

**Use case:** The LLM generates a response containing placeholders, and the parser fills them in with known values from the executor input — useful for personalized messages, dynamic templates, or mail-merge patterns.

::: code-group

```[Output]
Hello Alice! Your order #12345 has shipped.
```

```[Response]
Hello {{name}}! Your order #{{orderId}} has shipped.
```

```[Attributes passed to parser]
{ name: "Alice", orderId: "12345" }
```

:::

## List to JSON

`listToJson`
Parses key:value lines (separated by newlines) into a **single flat object**. Each line becomes one property — the key is derived from the text before the first colon, and the value is the text after it. Keys are camelCased by default.

Returns: object (flat key-value pairs)

::: warning
This parser produces a single object, not an array. If the LLM output contains duplicate keys, it throws `Duplicate key in key/value input.` (`parser.parse_failed`). If you need to preserve multiple records with the same keys, use [`listToKeyValue`](#list-to-key-value) instead (which returns an array of `{ key, value }` pairs).
:::

> **Example Prompt:** <br>Extract the following information. Reply only with: Color: the color\nName: the name\nType: the type

```typescript
const parser = createParser("listToJson");
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `keyTransform` | `"camelCase" \| "preserve"` | `"camelCase"` | How to transform keys. `"camelCase"` converts keys like "First Name" to "firstName". `"preserve"` keeps the original key text (trimmed). |
| `schema` | `JSONSchema` | `undefined` | Optional JSON Schema to validate and enforce types on the output. |
| `validateSchema` | `boolean` | `true` (when `schema` is set) | When a schema is provided, `required` fields and type/constraint checks are enforced by default. Set to `false` to skip the checks: numeric strings and `"true"`/`"false"` are still converted for `number`/`integer` and `boolean` properties and defaults are applied, but a value that can't be converted stays the original string (`score: high` gives `"high"`), out-of-`enum` values pass through, a missing `required` key is left out, and unknown keys are kept unless the schema sets `additionalProperties: false` (`defineSchema` sets it on the top-level object). |

::: code-group

```[Output]
{
    "color": "Red",
    "name": "Apple",
    "type": "Fruit"
}
```

```[Response]
Color: Red
Name: Apple
Type: Fruit
```

:::

**Choosing between `listToJson` and `listToKeyValue`:**

| Parser | Returns | Best for |
| --- | --- | --- |
| `listToJson` | `{ key: value, ... }` (flat object) | Extracting a fixed set of unique fields from a response |
| `listToKeyValue` | `Array<{ key, value }>` | Preserving order, handling duplicate keys, or iterating over pairs |

## JSON

`json`
Parse an expected stringified JSON object or array into a valid object. Schema can be passed in to enforce schema and provide default values.
Returns: object | array

```ts
const parser = createParser("json");
```

Options:
| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `schema` | `JSONSchema` | `undefined` | Optional JSON Schema to validate and enforce types on the output. Use with [`defineSchema`](/parser/#defineschema) for full type inference. |
| `validateSchema` | `boolean` | `true` (when `schema` is set) | When a schema is provided, `required` fields and type/constraint checks are enforced by default: invalid or incomplete input throws `parser.schema_validation_failed`. Set to `false` to opt out into filter/default-only behavior (strips unknown keys and applies defaults, but does **not** check `required` or types). See the warning below for what the result can contain. |
| `match` | `"exact" \| "extract"` | `"exact"` | `"exact"` parses the entire response as JSON. `"extract"` finds one JSON object or array in surrounding text. A bracketed span that isn't valid JSON is skipped whole, so nothing nested inside it is returned: `{name: "x", tags: ["a"]}` throws instead of yielding `["a"]`. |

::: warning Default is `match: "exact"`
In `"exact"` mode the whole trimmed response must be JSON. A response that is **only** a fenced code block (tagged `` ```json `` or untagged) also works, because the fence is stripped first. Any text around the JSON, such as `` Sure! ```json {...}``` ``, throws `Invalid JSON input.` (`parser.parse_failed`). Pass `{ match: "extract" }` to pull the JSON out of surrounding text.

The `Invalid JSON input.` error's `context` helps you debug it. `context.reason` is `"invalid_json"`. `context.errorPosition` is the character offset of the syntax error in the original response, when the runtime reports one. If the response holds exactly one complete JSON object or array inside other text, `context.resolution` suggests switching to `match: "extract"`. Truncated JSON never gets this hint.

In `"extract"` mode, a response with more than one JSON object or array (`{"a":1} and {"b":2}`) throws `Multiple JSON values found in input.` rather than guessing. In both modes the root value must be an object or array, so a bare string or number such as `"hi"` throws.
:::

::: warning
Providing a `schema` enforces `required` fields by default. Input missing a required field throws rather than returning a partial object. Defaults are applied **after** validation, so a `default` does not satisfy a `required` field. Pass `validateSchema: false` only if you intentionally want the legacy strip-and-default behavior without `required` enforcement.

With `validateSchema: false`, nothing is checked, so the result can contradict the type inferred from the schema:

- A `number` or `integer` property that isn't a number or numeric string becomes `NaN`, including `null` on a nullable property. `JSON.stringify` prints `NaN` as `null`.
- Other mistyped or out-of-`enum` values pass through unchanged. Only `"true"`/`"false"` strings on a `boolean` property are converted.
- A missing `required` key with no `default` is left out.
- Keys not listed in the schema's `properties` are dropped, even without `additionalProperties: false`.
- An array root parsed against an `object` schema becomes `{}`, plus any defaults.
:::

::: code-group

```[Output]
{
    "name": "Greg",
    "age": "89"
}
```

````[Response]
```json
{ "name": "Greg", "age": "89" }
```

or

{ "name": "Greg", "age": "89" }
````

:::

---

::: tip
You still need to instruct the LLM to respond with a certain format, and the parser will turn that response into a data-type useful to your application.
:::
