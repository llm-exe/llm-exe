import { withDefaultModel } from "@/llm/_utils.withDefaultModel";
import { deprecateShorthand } from "@/llm/_utils.deprecationWarning";
import { Config } from "@/types";
import { getEnvironmentVariable } from "@/utils/modules/getEnvironmentVariable";
import { googleGeminiPromptSanitize } from "./promptSanitize";
import { OutputGoogleGeminiChat } from "@/llm/output/google.gemini";
import { cleanJsonSchemaFor } from "@/llm/output/_utils/cleanJsonSchemaFor";

/**
 * Gemini exposes `thinkingConfig.thinkingBudget` on every thinking-capable
 * model from 2.5 onward. Matching on the version rather than a literal list of
 * model ids keeps `effort` working as new models ship — pre-2.5 models (1.5,
 * 2.0) have no thinking budget, so they still drop the option.
 */
function supportsThinkingBudget(model: unknown) {
  if (typeof model !== "string") return false;
  const version = /^gemini-(\d+)\.(\d+)(?:-|$)/.exec(model);
  if (!version) return false;
  const major = Number(version[1]);
  const minor = Number(version[2]);
  return major > 2 || (major === 2 && minor >= 5);
}

/**
 * Gemini 4 and Helium document named thinking levels instead of a token budget,
 * and their names have no minor version for supportsThinkingBudget to read.
 */
function usesThinkingLevel(model: unknown) {
  return typeof model === "string" && /^gemini-(?:4|helium)(?:-|$)/.test(model);
}

const googleGeminiChatV1: Config = {
  key: "google.chat.v1",
  provider: "google.chat",
  endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{{model}}:generateContent?key={{geminiApiKey}}`,
  options: {
    effort: {},
    prompt: {},
    temperature: {},
    topP: {},
    maxTokens: {},
    stopSequences: {},
    geminiApiKey: {
      default: getEnvironmentVariable("GEMINI_API_KEY"),
    },
  },
  method: "POST",
  headers: `{"Content-Type": "application/json" }`,
  mapBody: {
    prompt: {
      key: "contents",
      transform: googleGeminiPromptSanitize,
    },
    temperature: {
      key: "generationConfig.temperature",
    },
    topP: {
      key: "generationConfig.topP",
    },
    maxTokens: {
      key: "generationConfig.maxOutputTokens",
    },
    stopSequences: {
      key: "generationConfig.stopSequences",
    },
    effort: {
      key: "generationConfig.thinkingConfig.thinkingBudget",
      transform: (v, _s, output) => {
        if (
          typeof v !== "string" ||
          !["minimal", "low", "medium", "high"].includes(v)
        ) {
          return undefined;
        }
        if (usesThinkingLevel(_s.model)) {
          // Of these models, only Helium has a "minimal" level.
          output["generationConfig.thinkingConfig.thinkingLevel"] =
            v === "minimal" && !_s.model.startsWith("gemini-helium")
              ? "low"
              : v;
          return undefined;
        }
        if (supportsThinkingBudget(_s.model)) {
          if (v === "low" || v === "minimal") {
            return 1024;
          } else if (v === "medium") {
            return 8192;
          } else if (v === "high") {
            return 24576;
          }
        }
        return undefined;
      },
    },
  },
  mapOptions: {
    functionCall: (call) => ({
      toolConfig: {
        functionCallingConfig: {
          mode: call === "any" ? "any" : call === "none" ? "none" : "auto",
        },
      },
    }),

    functions: (functions) => ({
      tools: [
        {
          functionDeclarations: functions.map((f) => ({
            name: f.name,
            description: f.description,
            parameters: cleanJsonSchemaFor(f.parameters, "google.chat"),
          })),
        },
      ],
    }),
  },
  transformResponse: OutputGoogleGeminiChat,
};

export const google = {
  "google.chat.v1": googleGeminiChatV1,

  "google.gemini-4-carbon": withDefaultModel(
    googleGeminiChatV1,
    "gemini-4-carbon"
  ),
  "google.gemini-3.1-flash-lite": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.1-flash-lite"
  ),
  // Google auto-routes gemini-3.5-flash to 3.6 and gemini-3.7-flash to 3.8 and
  // has pulled both from AI Studio's picker, but publishes no shutdown date for
  // anything in the 3.x flash line (checked 2026-10-15). They stay as working,
  // non-deprecated shorthands; new code should prefer 3.8. See issue #846.
  "google.gemini-3.5-flash": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.5-flash"
  ),
  "google.gemini-3.5-flash-lite": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.5-flash-lite"
  ),
  "google.gemini-3.6-flash": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.6-flash"
  ),
  "google.gemini-3.7-flash": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.7-flash"
  ),
  "google.gemini-3.8-flash": withDefaultModel(
    googleGeminiChatV1,
    "gemini-3.8-flash"
  ),

  // Google limits the 2.5 line to projects that have used it before (a new
  // project gets a 404). Google has since deprecated gemini-2.5-pro and
  // gemini-2.5-flash, and from 2026-12-01 it silently re-routes their API
  // requests: 2.5-pro to gemini-3.8-flash, 2.5-flash to gemini-3.5-flash-lite.
  // Calls keep succeeding, but on a lower-tier model, so these shorthands now
  // warn. gemini-2.5-flash-lite is not deprecated and is served "until further
  // notice", so it does not warn (checked 2026-11-05). See issues #762, #935.
  "google.gemini-2.5-flash-lite": withDefaultModel(
    googleGeminiChatV1,
    "gemini-2.5-flash-lite"
  ),
  ...deprecateShorthand("google.gemini-2.5-flash", {
    config: withDefaultModel(googleGeminiChatV1, "gemini-2.5-flash"),
    message:
      'Model "google.gemini-2.5-flash" is deprecated by Google. From 2026-12-01, Google re-routes its requests to gemini-3.5-flash-lite, a Flash-Lite model. Migrate to "google.gemini-3.8-flash" to stay on the Flash tier.',
  }),
  ...deprecateShorthand("google.gemini-2.5-pro", {
    config: withDefaultModel(googleGeminiChatV1, "gemini-2.5-pro"),
    message:
      'Model "google.gemini-2.5-pro" is deprecated by Google. From 2026-12-01, Google re-routes its requests to gemini-3.8-flash, a Flash-tier model. Migrate to "google.gemini-3.8-flash", the replacement Google names, or to "google.gemini-4-carbon", its strongest reasoning model.',
  }),

  // Deprecated
  // Shut down by Google — kept only so existing code warns instead of
  // failing silently. Slated for removal in the next major release.
  ...deprecateShorthand("google.gemini-2.0-flash", {
    config: withDefaultModel(googleGeminiChatV1, "gemini-2.0-flash"),
    message:
      'Model "google.gemini-2.0-flash" was shut down by Google on 2026-06-01 and will fail at the API. Migrate to "google.gemini-3.8-flash".',
  }),
  ...deprecateShorthand("google.gemini-2.0-flash-lite", {
    config: withDefaultModel(googleGeminiChatV1, "gemini-2.0-flash-lite"),
    message:
      'Model "google.gemini-2.0-flash-lite" was shut down by Google on 2026-06-01 and will fail at the API. Migrate to "google.gemini-3.1-flash-lite".',
  }),
  ...deprecateShorthand("google.gemini-1.5-pro", {
    config: withDefaultModel(googleGeminiChatV1, "gemini-1.5-pro"),
    message:
      'Model "google.gemini-1.5-pro" was shut down by Google on 2025-09-29 and will fail at the API. Migrate to "google.gemini-3.8-flash", or to "google.gemini-4-carbon", Google\'s strongest reasoning model.',
  }),
};
