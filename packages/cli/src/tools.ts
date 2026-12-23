import type { ToolDefinition } from "@noesis/core";

export const echoTool: ToolDefinition = {
  spec: {
    name: "echo",
    description: "Echo the given text back. Used to demonstrate the tool loop.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The text to echo." },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },

  execute(args) {
    const text = (args as { text?: unknown } | null)?.text;
    if (typeof text !== "string") {
      return {
        content: 'echo: expected an object with a string "text" argument',
        isError: true,
      };
    }
    return { content: `echo: ${text}` };
  },
};
