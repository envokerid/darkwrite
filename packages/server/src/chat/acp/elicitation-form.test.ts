import type { CreateElicitationRequest } from "@agentclientprotocol/sdk";
import { describe, expect, it } from "vitest";
import { contentOf, questionsOf } from "./elicitation-form";

/** The form OpenCode's question tool sends, as captured from `opencode acp`. */
const OPENCODE_QUESTION: CreateElicitationRequest = {
  sessionId: "ses_1",
  toolCallId: "call_1",
  mode: "form",
  message: "Questions",
  requestedSchema: {
    type: "object",
    properties: {
      q0: {
        type: "string",
        title: "Greeting style",
        description: "Should the greeting be formal or casual?",
        oneOf: [
          { const: "Casual", title: "Casual", description: "Relaxed" },
          { const: "Formal", title: "Formal", description: "Polished" },
        ],
      },
      q0_custom: {
        type: "string",
        title: "Greeting style (other)",
        description: "Type your own answer",
      },
    },
    required: [],
  },
};

describe("questionsOf", () => {
  it("turns OpenCode's question form into one choice with an Other field", () => {
    expect(questionsOf(OPENCODE_QUESTION)).toEqual([
      {
        id: "q0",
        title: "Greeting style",
        description: "Should the greeting be formal or casual?",
        required: false,
        kind: "single",
        customId: "q0_custom",
        options: [
          { value: "Casual", label: "Casual", description: "Relaxed" },
          { value: "Formal", label: "Formal", description: "Polished" },
        ],
      },
    ]);
  });

  it("maps every field type", () => {
    const questions = questionsOf({
      sessionId: "ses_1",
      mode: "form",
      message: "Setup",
      requestedSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          count: { type: "integer", title: "Count" },
          confirm: { type: "boolean", title: "Confirm" },
          tags: {
            type: "array",
            items: { type: "string", enum: ["a", "b"] },
          },
        },
        required: ["name"],
      },
    });
    expect(questions?.map((q) => [q.id, q.kind, q.required])).toEqual([
      ["name", "text", true],
      ["count", "number", false],
      ["confirm", "boolean", false],
      ["tags", "multi", false],
    ]);
    expect(questions?.[3].options).toEqual([
      { value: "a", label: "a" },
      { value: "b", label: "b" },
    ]);
  });

  it("uses the description as the title when a field has none", () => {
    const questions = questionsOf({
      sessionId: "ses_1",
      mode: "form",
      message: "Web Search",
      requestedSchema: {
        type: "object",
        properties: {
          choice: {
            type: "string",
            description: "Allow OpenCode to search the web?",
            oneOf: [{ const: "allow", title: "Allow" }],
          },
          name: { type: "string" },
        },
      },
    });
    expect(questions?.map((q) => [q.title, q.description])).toEqual([
      ["Allow OpenCode to search the web?", undefined],
      ["name", undefined],
    ]);
  });

  it("ignores URL elicitations", () => {
    expect(
      questionsOf({
        sessionId: "ses_1",
        mode: "url",
        message: "Sign in",
        url: "https://example.com",
        elicitationId: "e1",
      }),
    ).toBeNull();
  });
});

describe("contentOf", () => {
  it("leaves out empty answers", () => {
    expect(
      contentOf({ q0: "Casual", q0_custom: "", tags: [], confirm: false }),
    ).toEqual({ q0: "Casual", confirm: false });
  });
});
