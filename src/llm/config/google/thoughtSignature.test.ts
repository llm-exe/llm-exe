import { configs } from "@/llm/config";
import { mapBody } from "@/llm/_utils.mapBody";
import { OutputGoogleGeminiChat } from "@/llm/output/google.gemini";
import { createChatPrompt } from "@/prompt";
import { createDialogue } from "@/state";
import { IChatMessages, OutputResultsFunction } from "@/types";

// Gemini signs the first functionCall of each step and rejects the next
// request (HTTP 400) when that call comes back without its signature. Google
// documents this value for calls that never had one:
// https://aistudio.google.com/docs/thought-signatures?generate-content=true
const PLACEHOLDER = "skip_thought_signature_validator";

const lookup = (id: string) => ({ name: "lookup_box", args: { id } });

const reply = OutputGoogleGeminiChat({
  responseId: "resp",
  modelVersion: "gemini-3.8-flash",
  candidates: [
    {
      content: {
        role: "model",
        parts: [
          { functionCall: lookup("A7"), thoughtSignature: "sig-1" },
          { functionCall: lookup("B2") },
        ],
      },
      finishReason: "STOP",
    },
  ],
  usageMetadata: {
    promptTokenCount: 1,
    candidatesTokenCount: 1,
    totalTokenCount: 2,
  },
} as any);

function requestParts(history: IChatMessages) {
  const prompt = createChatPrompt("Look up boxes.").addFromHistory(history);
  const { contents } = mapBody(configs["google.chat.v1"].mapBody, {
    prompt: prompt.format({}),
    model: "gemini-3.8-flash",
  }) as { contents: { role: string; parts: Record<string, any>[] }[] };
  return contents.map(({ role, parts }) => ({ role, parts }));
}

const modelParts = (history: IChatMessages) =>
  requestParts(history)
    .filter(({ role }) => role === "model")
    .map(({ parts }) => parts);

describe("gemini thought signatures", () => {
  it("sends a reply's signature back on the call it came with", () => {
    const chat = createDialogue("chat")
      .setUserMessage("A7 and B2?")
      .addFromOutput(reply as any)
      .setToolMessage("fragile", "lookup_box", "resp-0")
      .setToolMessage("heavy", "lookup_box", "resp-1");

    expect(modelParts(chat.getHistory())).toEqual([
      [
        { functionCall: lookup("A7"), thoughtSignature: "sig-1" },
        { functionCall: lookup("B2") },
      ],
    ]);
  });

  it("keeps the signature when history is saved as JSON and loaded again", () => {
    const chat = createDialogue("chat")
      .setUserMessage("A7 and B2?")
      .addFromOutput(reply as any);
    const loaded = createDialogue("loaded").setHistory(
      JSON.parse(JSON.stringify(chat.getHistory()))
    );

    expect(modelParts(loaded.getHistory())[0][0]).toEqual({
      functionCall: lookup("A7"),
      thoughtSignature: "sig-1",
    });
  });

  it("takes the signature from a tool call added by hand", () => {
    const [call] = reply.content as OutputResultsFunction[];
    const chat = createDialogue("chat")
      .setUserMessage("A7?")
      .setToolCallMessage({
        name: call.name,
        arguments: JSON.stringify(call.input),
        id: call.functionId,
        thoughtSignature: call.thoughtSignature,
      });

    expect(modelParts(chat.getHistory())).toEqual([
      [{ functionCall: lookup("A7"), thoughtSignature: "sig-1" }],
    ]);
  });

  it("marks only the first of several unsigned calls made together", () => {
    const chat = createDialogue("chat")
      .setUserMessage("A7 and B2?")
      .setToolCallMessage({ name: "lookup_box", arguments: '{"id":"A7"}' })
      .setToolCallMessage({ name: "lookup_box", arguments: '{"id":"B2"}' });

    expect(modelParts(chat.getHistory())).toEqual([
      [
        { functionCall: lookup("A7"), thoughtSignature: PLACEHOLDER },
        { functionCall: lookup("B2") },
      ],
    ]);
  });

  it("marks an unsigned call that a tool result separates from the signed one", () => {
    const chat = createDialogue("chat")
      .setUserMessage("A7 and B2?")
      .setToolCallMessage({
        name: "lookup_box",
        arguments: '{"id":"A7"}',
        thoughtSignature: "sig-1",
      })
      .setToolMessage("fragile", "lookup_box")
      .setToolCallMessage({ name: "lookup_box", arguments: '{"id":"B2"}' })
      .setToolMessage("heavy", "lookup_box");

    expect(modelParts(chat.getHistory())).toEqual([
      [{ functionCall: lookup("A7"), thoughtSignature: "sig-1" }],
      [{ functionCall: lookup("B2"), thoughtSignature: PLACEHOLDER }],
    ]);
  });

  it("marks the call, not the text before it", () => {
    const chat = createDialogue("chat")
      .setUserMessage("A7?")
      .setAssistantMessage("Looking.")
      .setToolCallMessage({ name: "lookup_box", arguments: '{"id":"A7"}' });

    expect(modelParts(chat.getHistory())).toEqual([
      [
        { text: "Looking." },
        { functionCall: lookup("A7"), thoughtSignature: PLACEHOLDER },
      ],
    ]);
  });

  it("adds nothing to a conversation without tool calls", () => {
    const chat = createDialogue("chat").setMessageTurn("Hi", "Hello");

    expect(JSON.stringify(requestParts(chat.getHistory()))).not.toContain(
      "thoughtSignature"
    );
  });
});
