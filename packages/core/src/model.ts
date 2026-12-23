/** A tool the model may call. `inputSchema` is a JSON Schema object. */
export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: unknown;
}

/** One message in a provider-independent model request. */
export type ModelMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };

/**
 * One request to a model. As the agent grows this will also carry tools,
 * and will be built from canonical session events by a context builder.
 */
export interface ModelRequest {
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSpec[];
}

/**
 * Semantic events yielded by a ModelProvider for one request.
 *
 * `completed` is the only normal ending. A stream that ends before it is
 * reported as an error: the response may have been cut off.
 */
export type ModelEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_call_complete"; call: ToolCall }
  | { type: "completed" };

export interface ModelStreamOptions {
  signal?: AbortSignal;
}

export interface ModelProvider {
  stream(
    request: ModelRequest,
    options?: ModelStreamOptions,
  ): AsyncIterable<ModelEvent>;
}
