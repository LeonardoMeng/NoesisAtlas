import type { ToolSpec } from "./model";

export interface ToolResult {
  content: string;
  isError?: boolean;
}

export interface ToolDefinition {
  spec: ToolSpec;
  execute(args: unknown): ToolResult | Promise<ToolResult>;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  register(tool: ToolDefinition): void {
    const name = tool.spec.name;
    if (this.tools.has(name)) {
      throw new Error(`Tool already registered: ${name}`);
    }
    this.tools.set(name, tool);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  specs(): ToolSpec[] {
    return Array.from(this.tools.values(), (tool) => tool.spec);
  }
}
