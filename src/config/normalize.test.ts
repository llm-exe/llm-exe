import { normalizeConfig, mergeData } from "./normalize";
import { isLlmExeError } from "@/errors";

const base = {
  provider: "openai.chat-mock.v1",
  message: "Summarize: {{text}}",
};

function thrownBy(config: unknown): unknown {
  try {
    normalizeConfig(config);
  } catch (error) {
    return error;
  }
  throw new Error("normalizeConfig accepted the config");
}

describe("mergeData", () => {
  it("returns base when override is undefined", () => {
    expect(mergeData({ a: 1 }, undefined)).toEqual({ a: 1 });
  });

  it("returns override (cloned) when base is undefined", () => {
    const override = { a: 1 };
    const result = mergeData(undefined, override);
    expect(result).toEqual({ a: 1 });
    expect(result).not.toBe(override);
  });

  it("merges plain objects recursively", () => {
    expect(
      mergeData({ a: { x: 1, y: 2 } }, { a: { y: 3, z: 4 } })
    ).toEqual({ a: { x: 1, y: 3, z: 4 } });
  });

  it("replaces arrays rather than merging them", () => {
    expect(mergeData({ a: [1, 2, 3] }, { a: [9] })).toEqual({ a: [9] });
  });

  it("ignores undefined override values (does not clobber)", () => {
    expect(mergeData({ a: 1 }, { a: undefined })).toEqual({ a: 1 });
  });

  it("lets null replace", () => {
    expect(mergeData({ a: 1 }, { a: null })).toEqual({ a: null });
  });

  it("strips __proto__ and does NOT pollute Object.prototype", () => {
    const malicious = JSON.parse('{"__proto__": {"polluted": true}}');
    const result = mergeData({ safe: 1 }, malicious);
    expect(({} as any).polluted).toBeUndefined();
    expect((result as any).polluted).toBeUndefined();
    expect(result).toEqual({ safe: 1 });
  });

  it("strips constructor/prototype keys at nested levels", () => {
    const malicious = JSON.parse(
      '{"a": {"constructor": {"bad": 1}, "prototype": {"bad": 2}, "ok": 3}}'
    );
    const result = mergeData({}, malicious) as any;
    expect(result.a).toEqual({ ok: 3 });
    expect(({} as any).bad).toBeUndefined();
  });
});

describe("normalizeConfig", () => {
  it("defaults parser to 'string'", () => {
    expect(normalizeConfig(base).parser).toBe("string");
  });

  it("accepts `output` as an alias for `parser`", () => {
    expect(normalizeConfig({ ...base, output: "json" }).parser).toBe("json");
  });

  it("prefers `parser` over `output` when both present", () => {
    expect(
      normalizeConfig({ ...base, parser: "json", output: "boolean" }).parser
    ).toBe("json");
  });

  it("strips the `output` key (additionalProperties is false)", () => {
    const result = normalizeConfig({ ...base, output: "json" }) as any;
    expect(result.output).toBeUndefined();
  });

  it("applies patch with caller > file precedence", () => {
    const result = normalizeConfig(base, { message: "Override" });
    expect(result.message).toBe("Override");
  });

  it("deep-merges patch.data over config.data", () => {
    const result = normalizeConfig(
      { ...base, data: { a: 1, nested: { x: 1 } } },
      { data: { nested: { y: 2 } } }
    );
    expect(result.data).toEqual({ a: 1, nested: { x: 1, y: 2 } });
  });

  it.each(["openai", "toString", "__proto__"])(
    "names the rejected provider and a valid one for %s",
    (provider) => {
      expect(thrownBy({ ...base, provider })).toMatchObject({
        code: "configuration.invalid_config",
        message: `Invalid executor config at \`provider\`: expected a useLlm key such as "openai.chat.v1", not "${provider}".`,
        context: { availableProviders: expect.arrayContaining(["openai.chat.v1"]) },
      });
    }
  );

  it.each([
    ["message is missing", { provider: "openai.chat-mock.v1" }],
    ["message is only whitespace", { ...base, message: "   " }],
    ["the config is not an object", "not an object"],
  ])("throws invalid_config when %s", (_, config) => {
    const error = thrownBy(config);
    expect(isLlmExeError(error)).toBe(true);
    expect(error).toMatchObject({ code: "configuration.invalid_config" });
  });
});
