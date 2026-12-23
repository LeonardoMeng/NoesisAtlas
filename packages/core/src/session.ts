import type { ToolCall } from "./model";

export interface SessionEventMeta {
  id: string;
  at: string;
}

/** The payload of a SessionEvent before Session assigns id / at. */
export type SessionEventDraft =
  | { type: "user_message"; content: string }
  | { type: "assistant_message"; content: string; toolCalls?: ToolCall[] }
  | {
      type: "tool_result";
      toolCallId: string;
      toolName: string;
      content: string;
      isError: boolean;
    };

/**
 * An append-only fact about the conversation. These events are the canonical
 * history; ModelRequest is only a projection built from them.
 */
export type SessionEvent = SessionEventDraft & SessionEventMeta;

export interface SessionOptions {
  id?: string;
  events?: readonly SessionEvent[];
  /** Injectable for deterministic tests. */
  now?: () => string;
  /** Injectable for deterministic tests. */
  nextId?: () => string;
}

export class Session {
  readonly id: string;
  private readonly eventList: SessionEvent[];
  private readonly now: () => string;
  private readonly nextId: () => string;

  constructor(options: SessionOptions = {}) {
    this.id = options.id ?? crypto.randomUUID();
    this.eventList = [...(options.events ?? [])];
    this.now = options.now ?? (() => new Date().toISOString());
    this.nextId = options.nextId ?? (() => crypto.randomUUID());
  }

  append(draft: SessionEventDraft): SessionEvent {
    const event = {
      ...draft,
      id: this.nextId(),
      at: this.now(),
    } as SessionEvent;
    this.eventList.push(event);
    return event;
  }

  get events(): readonly SessionEvent[] {
    return this.eventList;
  }
}
