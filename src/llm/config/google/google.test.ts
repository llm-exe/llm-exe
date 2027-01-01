import { google } from "@/llm/config/google";
import { mapBody } from "@/llm/_utils.mapBody";
import { Config } from "@/types";

describe("google configuration", () => {
  const googleChatV1 = google["google.chat.v1"] as Config;
  const googleGemini2Flash = google["google.gemini-2.0-flash"] as Config;

  describe("google.chat.v1", () => {
    it("should have the correct key, provider, endpoint, and method", () => {
      expect(googleChatV1.key).toBe("google.chat.v1");
      expect(googleChatV1.provider).toBe("google.chat");
      expect(googleChatV1.endpoint).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/{{model}}:generateContent?key={{geminiApiKey}}"
      );
      expect(googleChatV1.method).toBe("POST");
    });

    it("should have correct headers", () => {
      expect(googleChatV1.headers).toBe(
        `{"Content-Type": "application/json" }`
      );
    });

    it("should transform the prompt correctly", () => {
      const transformPrompt = googleChatV1.mapBody.prompt.transform as (
        v: any
      ) => any;
      expect(transformPrompt("Hello")).toEqual([
        { role: "user", parts: [{ text: "Hello" }] },
      ]);
      expect(transformPrompt([{ role: "user", content: "Hello" }])).toEqual([
        { parts: [{ text: "Hello" }], role: "user" },
      ]);
    });
  });

  describe("google.chat.v1 sampling options", () => {
    it("declares sampling options", () => {
      expect(googleChatV1.options).toMatchObject({
        temperature: {},
        topP: {},
        maxTokens: {},
        stopSequences: {},
      });
    });

    it("maps sampling params into generationConfig.*", () => {
      expect(googleChatV1.mapBody.temperature).toEqual({
        key: "generationConfig.temperature",
      });
      expect(googleChatV1.mapBody.topP).toEqual({
        key: "generationConfig.topP",
      });
      expect(googleChatV1.mapBody.maxTokens).toEqual({
        key: "generationConfig.maxOutputTokens",
      });
      expect(googleChatV1.mapBody.stopSequences).toEqual({
        key: "generationConfig.stopSequences",
      });
    });

    it("produces a body with generationConfig when sampling params are set", () => {
      // Gemini puts the model in the URL path, not the body — only generationConfig is asserted.
      const body = mapBody(googleChatV1.mapBody, {
        model: "gemini-2.0-flash",
        prompt: "hi",
        temperature: 0,
        topP: 0.9,
        maxTokens: 256,
        stopSequences: ["\n"],
      });
      expect(body).toMatchObject({
        generationConfig: {
          temperature: 0,
          topP: 0.9,
          maxOutputTokens: 256,
          stopSequences: ["\n"],
        },
      });
    });
  });

  describe("google.chat.v1 effort transform", () => {
    const effortTransform = googleChatV1.mapBody.effort.transform as (
      v: any,
      s: any
    ) => any;

    it("should return 1024 for 'low' on a supported model", () => {
      expect(effortTransform("low", { model: "gemini-2.5-pro" })).toBe(1024);
    });

    it("should return 1024 for 'minimal' on a supported model", () => {
      expect(effortTransform("minimal", { model: "gemini-2.5-flash" })).toBe(
        1024
      );
    });

    it("should return 8192 for 'medium' on a supported model", () => {
      expect(effortTransform("medium", { model: "gemini-2.5-pro" })).toBe(
        8192
      );
    });

    it("should return 24576 for 'high' on a supported model", () => {
      expect(effortTransform("high", { model: "gemini-2.5-flash" })).toBe(
        24576
      );
    });

    it("should return undefined for unsupported model", () => {
      expect(effortTransform("high", { model: "gemini-2.0-flash" })).toBe(
        undefined
      );
    });

    it("should return undefined for non-string value", () => {
      expect(effortTransform(123, { model: "gemini-2.5-pro" })).toBe(
        undefined
      );
    });

    it("should return undefined for unsupported effort level", () => {
      expect(effortTransform("max", { model: "gemini-2.5-pro" })).toBe(
        undefined
      );
    });

    it("should work with gemini-2.5-flash-lite model", () => {
      expect(
        effortTransform("medium", { model: "gemini-2.5-flash-lite" })
      ).toBe(8192);
    });

    it.each([
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.7-flash",
      "gemini-3.8-flash",
    ])("should apply the thinking budget on %s", (model) => {
      expect(effortTransform("medium", { model })).toBe(8192);
      expect(effortTransform("high", { model })).toBe(24576);
      expect(effortTransform("low", { model })).toBe(1024);
    });

    it("should apply the thinking budget on unreleased 2.5+ variants", () => {
      expect(effortTransform("medium", { model: "gemini-2.5-light" })).toBe(
        8192
      );
      expect(effortTransform("medium", { model: "gemini-4.0-pro" })).toBe(8192);
    });

    it.each(["gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-1.5-pro"])(
      "should return undefined for pre-2.5 model %s",
      (model) => {
        expect(effortTransform("high", { model })).toBeUndefined();
      }
    );

    it("should return undefined for a non-gemini or missing model", () => {
      expect(effortTransform("high", { model: "gpt-4o" })).toBeUndefined();
      expect(effortTransform("high", { model: "gemini-pro" })).toBeUndefined();
      expect(effortTransform("high", {})).toBeUndefined();
    });
  });

  describe("google.chat.v1 effort body mapping", () => {
    it("maps effort into generationConfig.thinkingConfig.thinkingBudget", () => {
      expect(googleChatV1.mapBody.effort.key).toBe(
        "generationConfig.thinkingConfig.thinkingBudget"
      );
    });

    it("nests thinkingBudget under generationConfig, not a top-level config", () => {
      const body = mapBody(googleChatV1.mapBody, {
        model: "gemini-2.5-pro",
        prompt: "hi",
        effort: "medium",
      });
      expect(body).toMatchObject({
        generationConfig: { thinkingConfig: { thinkingBudget: 8192 } },
      });
      expect(body).not.toHaveProperty("config");
    });

    it("keeps thinkingConfig alongside other generationConfig params", () => {
      const body = mapBody(googleChatV1.mapBody, {
        model: "gemini-2.5-flash",
        prompt: "hi",
        effort: "high",
        temperature: 0.5,
        maxTokens: 128,
      });
      expect(body.generationConfig).toMatchObject({
        temperature: 0.5,
        maxOutputTokens: 128,
        thinkingConfig: { thinkingBudget: 24576 },
      });
    });

    it.each([
      ["gemini-4-carbon", "minimal", "low"],
      ["gemini-4-carbon", "low", "low"],
      ["gemini-4-carbon", "medium", "medium"],
      ["gemini-4-carbon", "high", "high"],
      ["gemini-4-neon", "high", "high"],
      ["gemini-helium", "minimal", "minimal"],
      ["gemini-helium", "high", "high"],
    ])("sends %s a thinking level for effort %s", (model, effort, level) => {
      const body = mapBody(googleChatV1.mapBody, {
        model,
        prompt: "hi",
        effort,
        maxTokens: 128,
      });
      expect(body.generationConfig).toEqual({
        maxOutputTokens: 128,
        thinkingConfig: { thinkingLevel: level },
      });
    });

    it.each(["max", 123, undefined])(
      "sends gemini-4-carbon no thinkingConfig for effort %s",
      (effort) => {
        const body = mapBody(googleChatV1.mapBody, {
          model: "gemini-4-carbon",
          prompt: "hi",
          effort,
        });
        expect(body).not.toHaveProperty("generationConfig");
      }
    );

    it("omits thinkingConfig entirely when effort is not supported", () => {
      const body = mapBody(googleChatV1.mapBody, {
        model: "gemini-2.0-flash",
        prompt: "hi",
        effort: "high",
        temperature: 0.5,
      });
      expect(body.generationConfig).not.toHaveProperty("thinkingConfig");
      expect(body).not.toHaveProperty("config");
    });
  });

  describe("google.chat.v1 mapOptions", () => {
    it("should transform functionCall 'any' correctly", () => {
      const result = googleChatV1.mapOptions!.functionCall!("any", {});
      expect(result).toEqual({
        toolConfig: { functionCallingConfig: { mode: "any" } },
      });
    });

    it("should transform functionCall 'none' correctly", () => {
      const result = googleChatV1.mapOptions!.functionCall!("none", {});
      expect(result).toEqual({
        toolConfig: { functionCallingConfig: { mode: "none" } },
      });
    });

    it("should transform functionCall 'auto' correctly", () => {
      const result = googleChatV1.mapOptions!.functionCall!("auto", {});
      expect(result).toEqual({
        toolConfig: { functionCallingConfig: { mode: "auto" } },
      });
    });

    it("should transform functions to google format", () => {
      const functions = [
        {
          name: "search",
          description: "Search the web",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
          },
        },
      ];
      const result = googleChatV1.mapOptions!.functions!(functions, {});
      expect(result).toEqual({
        tools: [
          {
            functionDeclarations: [
              {
                name: "search",
                description: "Search the web",
                parameters: expect.objectContaining({
                  type: "object",
                  properties: { query: { type: "string" } },
                }),
              },
            ],
          },
        ],
      });
    });
  });

  describe("gemini-3.1-flash-lite", () => {
    const googleGemini31FlashLite = google[
      "google.gemini-3.1-flash-lite"
    ] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini31FlashLite.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini31FlashLite.method).toEqual(googleChatV1.method);
      expect(googleGemini31FlashLite.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.1-flash-lite", () => {
      expect(googleGemini31FlashLite.mapBody.model).toEqual({
        default: "gemini-3.1-flash-lite",
        key: "model",
      });
      expect(googleGemini31FlashLite.options.model).toEqual({
        default: "gemini-3.1-flash-lite",
      });
    });
  });

  describe("gemini-3.5-flash", () => {
    const googleGemini35Flash = google["google.gemini-3.5-flash"] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini35Flash.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini35Flash.method).toEqual(googleChatV1.method);
      expect(googleGemini35Flash.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.5-flash", () => {
      expect(googleGemini35Flash.mapBody.model).toEqual({
        default: "gemini-3.5-flash",
        key: "model",
      });
      expect(googleGemini35Flash.options.model).toEqual({
        default: "gemini-3.5-flash",
      });
    });
  });

  describe("gemini-3.5-flash-lite", () => {
    const googleGemini35FlashLite = google[
      "google.gemini-3.5-flash-lite"
    ] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini35FlashLite.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini35FlashLite.method).toEqual(googleChatV1.method);
      expect(googleGemini35FlashLite.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.5-flash-lite", () => {
      expect(googleGemini35FlashLite.mapBody.model).toEqual({
        default: "gemini-3.5-flash-lite",
        key: "model",
      });
      expect(googleGemini35FlashLite.options.model).toEqual({
        default: "gemini-3.5-flash-lite",
      });
    });
  });

  describe("gemini-3.6-flash", () => {
    const googleGemini36Flash = google["google.gemini-3.6-flash"] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini36Flash.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini36Flash.method).toEqual(googleChatV1.method);
      expect(googleGemini36Flash.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.6-flash", () => {
      expect(googleGemini36Flash.mapBody.model).toEqual({
        default: "gemini-3.6-flash",
        key: "model",
      });
      expect(googleGemini36Flash.options.model).toEqual({
        default: "gemini-3.6-flash",
      });
    });
  });

  describe("gemini-3.7-flash", () => {
    const googleGemini37Flash = google["google.gemini-3.7-flash"] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini37Flash.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini37Flash.method).toEqual(googleChatV1.method);
      expect(googleGemini37Flash.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.7-flash", () => {
      expect(googleGemini37Flash.mapBody.model).toEqual({
        default: "gemini-3.7-flash",
        key: "model",
      });
      expect(googleGemini37Flash.options.model).toEqual({
        default: "gemini-3.7-flash",
      });
    });
  });

  describe("gemini-3.8-flash", () => {
    const googleGemini38Flash = google["google.gemini-3.8-flash"] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini38Flash.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini38Flash.method).toEqual(googleChatV1.method);
      expect(googleGemini38Flash.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-3.8-flash", () => {
      expect(googleGemini38Flash.mapBody.model).toEqual({
        default: "gemini-3.8-flash",
        key: "model",
      });
      expect(googleGemini38Flash.options.model).toEqual({
        default: "gemini-3.8-flash",
      });
    });

    it("should carry no deprecation warning", () => {
      expect(googleGemini38Flash.deprecated).toBeUndefined();
    });

    it("should map effort to a thinking budget in the request body", () => {
      // effort has been silently dropped on three new gemini-3.* shorthands
      // (#772, #781, #846), so assert it through mapBody and not just the
      // transform.
      expect(
        mapBody(googleGemini38Flash.mapBody, {
          prompt: "Hello",
          // the model the shorthand resolves to, as the llm passes it through
          model: googleGemini38Flash.options.model.default,
          effort: "high",
        })
      ).toMatchObject({
        model: "gemini-3.8-flash",
        generationConfig: { thinkingConfig: { thinkingBudget: 24576 } },
      });
    });
  });

  describe("gemini-4-carbon", () => {
    const carbon = google["google.gemini-4-carbon"] as Config;

    it("should be based on googleChatV1 configuration", () => {
      expect(carbon.endpoint).toEqual(googleChatV1.endpoint);
      expect(carbon.method).toEqual(googleChatV1.method);
      expect(carbon.headers).toEqual(googleChatV1.headers);
      expect(carbon.deprecated).toBeUndefined();
    });

    it("should send its model and effort in the request body", () => {
      expect(
        mapBody(carbon.mapBody, {
          prompt: "Hello",
          // the model the shorthand resolves to, as the llm passes it through
          model: carbon.options.model.default,
          effort: "high",
        })
      ).toMatchObject({
        model: "gemini-4-carbon",
        generationConfig: { thinkingConfig: { thinkingLevel: "high" } },
      });
    });
  });

  describe("3.x flash shorthands", () => {
    it.each([
      "google.gemini-3.5-flash",
      "google.gemini-3.6-flash",
      "google.gemini-3.7-flash",
      "google.gemini-3.8-flash",
    ] as const)("%s carries no deprecation warning", (shorthand) => {
      // Google auto-routes 3.5 to 3.6 and 3.7 to 3.8, but has announced no
      // shutdown date for any of them (checked 2026-10-15). Warning on a model
      // Google still accepts requests for is the false claim issue #762 was
      // filed for.
      expect((google[shorthand] as Config).deprecated).toBeUndefined();
    });
  });

  describe("gemini-2.0-flash", () => {
    it("should be based on googleChatV1 configuration", () => {
      expect(googleGemini2Flash.endpoint).toEqual(googleChatV1.endpoint);
      expect(googleGemini2Flash.method).toEqual(googleChatV1.method);
      expect(googleGemini2Flash.headers).toEqual(googleChatV1.headers);
    });

    it("should override model in mapBody and options as gemini-2.0-flash", () => {
      expect(googleGemini2Flash.mapBody.model).toEqual({
        default: "gemini-2.0-flash",
        key: "model",
      });
      expect(googleGemini2Flash.options.model).toEqual({
        default: "gemini-2.0-flash",
      });
    });
  });

  describe("gemini-2.5 shorthands", () => {
    it.each([
      ["google.gemini-2.5-flash", "gemini-2.5-flash"],
      ["google.gemini-2.5-flash-lite", "gemini-2.5-flash-lite"],
      ["google.gemini-2.5-pro", "gemini-2.5-pro"],
    ] as const)("%s should resolve to %s", (shorthand, expectedModel) => {
      const config = google[shorthand] as Config;
      expect(config).toBeDefined();
      expect(config.options.model).toEqual({ default: expectedModel });
      expect(config.mapBody.model).toEqual({
        default: expectedModel,
        key: "model",
      });
    });

    it("google.gemini-2.5-flash-lite carries no deprecation warning", () => {
      // Google says gemini-2.5-flash-lite is not deprecated and is served
      // "until further notice" (checked 2026-11-05). Warning on a model Google
      // still serves is the false claim issue #762 was filed for.
      expect(
        (google["google.gemini-2.5-flash-lite"] as Config).deprecated
      ).toBeUndefined();
    });

    it.each([
      ["google.gemini-2.5-flash", "gemini-3.5-flash-lite"],
      ["google.gemini-2.5-pro", "gemini-3.8-flash"],
    ] as const)(
      "%s is deprecated and warns about the 2026-12-01 re-route to %s",
      (shorthand, reroutedTo) => {
        // Google re-routes these from 2026-12-01 to a lower-tier model, so
        // calls keep succeeding but silently downgrade. See issue #935.
        const config = google[shorthand] as Config;
        expect(config.deprecated?.shorthand).toEqual(shorthand);
        expect(config.deprecated?.message).toContain("2026-12-01");
        expect(config.deprecated?.message).toContain(reroutedTo);
        expect(config.deprecated?.message).toContain(
          '"google.gemini-3.8-flash"'
        );
      }
    );

    it("google.gemini-2.5-pro also names a model above the Flash tier (#812)", () => {
      expect(
        (google["google.gemini-2.5-pro"] as Config).deprecated?.message
      ).toContain('"google.gemini-4-carbon", its strongest reasoning model');
    });

    it("should be based on googleChatV1 configuration", () => {
      const config = google["google.gemini-2.5-pro"] as Config;
      expect(config.endpoint).toEqual(googleChatV1.endpoint);
      expect(config.method).toEqual(googleChatV1.method);
      expect(config.headers).toEqual(googleChatV1.headers);
    });
  });

  describe("retired shorthands", () => {
    it.each([
      [
        "google.gemini-2.0-flash",
        "gemini-2.0-flash",
        "google.gemini-3.8-flash",
      ],
      [
        "google.gemini-2.0-flash-lite",
        "gemini-2.0-flash-lite",
        // 3.1-flash-lite shuts down on 2027-05-07
        "google.gemini-3.5-flash-lite",
      ],
      ["google.gemini-1.5-pro", "gemini-1.5-pro", "google.gemini-4-carbon"],
    ] as const)(
      "%s should still resolve to %s but be marked deprecated",
      (shorthand, expectedModel, migrateTo) => {
        const config = google[shorthand] as Config;
        expect(config).toBeDefined();
        expect(config.options.model).toEqual({ default: expectedModel });
        expect(config.mapBody.model).toEqual({
          default: expectedModel,
          key: "model",
        });
        expect(config.deprecated?.shorthand).toEqual(shorthand);
        expect(config.deprecated?.message).toContain(migrateTo);
      }
    );
  });

  describe("deprecation messages", () => {
    const deprecated = Object.values(google as Record<string, Config>).filter(
      (config) => config.deprecated
    );

    it("only cites dates for shutdowns Google has already carried out", () => {
      expect(deprecated.length).toBeGreaterThan(0);
      for (const config of deprecated) {
        const message = config.deprecated!.message;
        // Google's deprecation table publishes "earliest possible" shutdown
        // dates, not commitments. Never promise a future shutdown date on
        // their behalf — a date in a message means it already happened.
        // The one exception is a re-route date Google has announced
        // (issue #935): requests keep succeeding, just on another model.
        expect(message).not.toMatch(/will shut down on/);
        if (/\d{4}-\d{2}-\d{2}/.test(message)) {
          expect(message).toMatch(
            /was shut down by Google on \d{4}-\d{2}-\d{2}|From \d{4}-\d{2}-\d{2}, Google re-routes its requests to /
          );
        }
      }
    });

    it("only points users at shorthands that exist and are not themselves deprecated", () => {
      expect(deprecated.length).toBeGreaterThan(0);
      for (const config of deprecated) {
        const targets =
          config.deprecated!.message.match(/google\.[\w.-]+?(?=")/g) ?? [];
        const migrateTo = targets.filter(
          (target) => target !== config.deprecated!.shorthand
        );
        expect(migrateTo.length).toBeGreaterThan(0);
        for (const target of migrateTo) {
          const replacement = (google as Record<string, Config>)[target];
          expect(replacement).toBeDefined();
          expect(replacement.deprecated).toBeUndefined();
        }
      }
    });
  });

  describe("image content through mapBody", () => {
    it("converts image_url blocks into inlineData parts in the request body", () => {
      const body = mapBody(googleChatV1.mapBody, {
        model: "gemini-2.0-flash",
        prompt: [
          { role: "user", content: "intro" },
          {
            role: "user",
            content: [
              { type: "text", text: "What is in this image?" },
              {
                type: "image_url",
                image_url: { url: "data:image/png;base64,iVBORw0KGgo=" },
              },
            ],
          },
        ],
      });

      expect(body.contents).toEqual([
        {
          role: "user",
          parts: [
            { text: "intro" },
            { text: "What is in this image?" },
            { inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } },
          ],
        },
      ]);
    });
  });
});
