import {
  BaseState,
  BaseStateItem,
  DefaultState,
  createState,
  createStateItem,
} from "@/state";
import * as pkg from "@/index";
import { createStateFrom } from "@/state/_functions";

/**
 * Tests the TextPrompt class
 */
describe("llm-exe:state/createStateFrom", () => {
  it("creates empty state if nothing provided", () => {
    const state = createStateFrom();
    expect(state).toBeInstanceOf(DefaultState);
    expect(state).toBeInstanceOf(BaseState);
  });

  it("creates empty state if empty object provided", async () => {
    const state = createStateFrom({});
    expect(state).toBeInstanceOf(DefaultState);
    expect(state).toBeInstanceOf(BaseState);
  });

  it("creates empty state if empty object provided", async () => {
    const state = createState();

    state.setAttribute("something", "someValue")

    const chat = state.createDialogue("chat");
    chat.setUserMessage("Hello");
    chat.setAssistantMessage("Hello There!!");

    const saved = state.serialize();
    const newState = createStateFrom(saved);
    expect(newState).toHaveProperty("dialogues");
    expect(newState.dialogues).toHaveProperty("chat");

    expect(newState).toHaveProperty("attributes");
    expect(newState.attributes).toHaveProperty("something");
    expect(newState.attributes.something).toEqual("someValue");
  });

  it("round-trips dialogues, context and attributes through JSON", () => {
    const state = createState();
    state.setAttribute("something", "someValue");
    const chat = state.createDialogue("chat");
    chat.setUserMessage("Hello");
    chat.setAssistantMessage("Hello There!!");
    // Set values through the item references, so this doesn't depend on
    // whether getContext() is typed as possibly undefined (#976).
    const intent = createStateItem("userIntent", "none");
    const count = createStateItem("count", 0);
    const tags = createStateItem<string[]>("tags", []);
    for (const item of [intent, count, tags]) state.createContextItem(item);
    intent.setValue("booking");
    count.setValue(3);
    tags.setValue(["a", "b"]);

    const saved = JSON.parse(JSON.stringify(state.serialize()));
    const restored = createStateFrom(saved);

    expect(restored.getContext("userIntent")).toBeInstanceOf(BaseStateItem);
    expect(restored.getContextValue("userIntent")).toEqual("booking");
    expect(restored.getContextValue("count")).toEqual(3);
    expect(restored.getContextValue("tags")).toEqual(["a", "b"]);
    expect(restored.getDialogue("chat").getHistory()).toEqual(
      chat.getHistory()
    );
    expect(restored.attributes).toEqual({ something: "someValue" });
    expect(restored.serialize()).toEqual(saved);
  });

  it("accepts a raw (unwrapped) context value", () => {
    const restored = createStateFrom({
      context: { userIntent: { name: "userIntent", value: "booking" } },
    });
    expect(restored.getContextValue("userIntent")).toEqual("booking");
  });

  describe("resuming a saved conversation", () => {
    const throughJson = (state: BaseState) =>
      JSON.parse(JSON.stringify(state.serialize()));

    it("keeps tool-call ids, names and content blocks through JSON", () => {
      const state = createState();
      state
        .createDialogue("agent")
        .setSystemMessage("Be brief")
        .setUserMessage(
          [
            { type: "text", text: "What is this?" },
            {
              type: "image_url",
              image_url: { url: "https://example.com/a.png" },
            },
          ],
          "greg"
        )
        .setToolCallMessage({
          id: "call_1",
          name: "lookup",
          arguments: '{"q":"a"}',
        })
        .setToolMessage("found it", "lookup", "call_1")
        .setAssistantMessage("It is a cat");

      const restored = createStateFrom(throughJson(state));

      expect(restored.getDialogue("agent").getHistory()).toEqual([
        { role: "system", content: "Be brief" },
        {
          role: "user",
          name: "greg",
          content: [
            { type: "text", text: "What is this?" },
            {
              type: "image_url",
              image_url: { url: "https://example.com/a.png" },
            },
          ],
        },
        {
          role: "function_call",
          function_call: {
            id: "call_1",
            name: "lookup",
            arguments: '{"q":"a"}',
          },
          content: null,
        },
        {
          role: "function",
          id: "call_1",
          name: "lookup",
          content: "found it",
        },
        { role: "assistant", content: "It is a cat" },
      ]);
    });

    it("does not write back into the saved snapshot when the restored state changes", () => {
      const state = createState();
      state.setAttribute("step", 1);
      state.createDialogue("chat").setUserMessage("Hello");
      state.createContextItem(createStateItem<string[]>("tags", ["a"]));
      const saved = throughJson(state);
      const before = JSON.parse(JSON.stringify(saved));

      const restored = createStateFrom(saved);
      restored.getDialogue("chat").setAssistantMessage("Hi");
      restored.getContextValue<string[]>("tags").push("b");
      restored.setAttribute("step", 2);

      expect(restored.getDialogue("chat").getHistory()).toHaveLength(2);
      expect(restored.getContextValue("tags")).toEqual(["a", "b"]);
      expect(saved).toEqual(before);
    });

    it.each([
      ["null", null],
      ["false", false],
      ["zero", 0],
      ["an empty string", ""],
      ["an object keyed by the item's own name", { item: "nested" }],
      ["an object with the item's name among other keys", { item: 1, b: 2 }],
      ["an empty object", {}],
    ])("restores a context value of %s unchanged", (_label, value) => {
      const state = createState();
      state.createContextItem(createStateItem<unknown>("item", value));

      const restored = createStateFrom(throughJson(state));

      expect(restored.getContextValue("item")).toEqual(value);
    });
  });

  it("falls back to the context key when a saved item has no usable name", () => {
    const restored = createStateFrom({
      context: { intent: { value: { intent: "booking" } }, empty: null },
    });

    expect(restored.getContext("intent").getKey()).toBe("intent");
    expect(restored.getContextValue("intent")).toBe("booking");
    expect(restored.getContext("empty")).toBeInstanceOf(BaseStateItem);
    expect(restored.getContextValue("empty")).toBeUndefined();
  });

  it("is exported from the package entry", () => {
    expect(pkg.createStateFrom).toBe(createStateFrom);
  });
});
