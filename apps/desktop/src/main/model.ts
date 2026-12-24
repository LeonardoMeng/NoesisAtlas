import type { ModelProvider } from "@noesis/core";
import { ResponsesApiProvider } from "@noesis/llm";

export interface Model {
  name: string;
  provider: ModelProvider;
}

/** The same variables as the CLI; null without a key. */
export function modelFromEnv(env: NodeJS.ProcessEnv): Model | null {
  const apiKey = env["OPENAI_API_KEY"];
  if (!apiKey) {
    return null;
  }
  const name = env["NOESIS_MODEL"] ?? "gpt-4.1-mini";
  const baseUrl = env["NOESIS_BASE_URL"] ?? env["OPENAI_BASE_URL"];
  return {
    name,
    provider: new ResponsesApiProvider({ apiKey, model: name, baseUrl }),
  };
}
