import { Session, type SessionEvent } from "./session";
import type { Vault } from "./vault";

const SESSIONS_DIR = ".noesis/users/me/sessions";

/**
 * Append-only JSONL persistence for a Session, backed by the Vault port.
 *
 * Path: .noesis/users/me/sessions/<session-id>.jsonl
 */
export class SessionLog {
  private readonly vault: Vault;

  constructor(vault: Vault) {
    this.vault = vault;
  }

  pathFor(sessionId: string): string {
    if (
      !/^[A-Za-z0-9._-]+$/.test(sessionId) ||
      sessionId === "." ||
      sessionId === ".."
    ) {
      throw new Error(`Invalid session id: ${sessionId}`);
    }
    return `${SESSIONS_DIR}/${sessionId}.jsonl`;
  }

  /** Ids of every stored session, in no particular order. */
  async list(): Promise<string[]> {
    const entries = await this.vault.list(SESSIONS_DIR);
    return entries
      .filter(({ kind, name }) => kind === "file" && name.endsWith(".jsonl"))
      .map(({ name }) => name.slice(0, -".jsonl".length));
  }

  async load(sessionId: string): Promise<Session> {
    const path = this.pathFor(sessionId);
    const file = await this.vault.read(path);
    if (!file) {
      return new Session({ id: sessionId });
    }

    const text = new TextDecoder().decode(file.bytes);
    return new Session({
      id: sessionId,
      events: parseSessionEvents(text, path),
    });
  }

  async append(sessionId: string, event: SessionEvent): Promise<void> {
    const path = this.pathFor(sessionId);
    const file = await this.vault.read(path);
    const existing = file ? new TextDecoder().decode(file.bytes) : "";
    const prefix =
      existing.length > 0 && !existing.endsWith("\n")
        ? `${existing}\n`
        : existing;
    const next = `${prefix}${JSON.stringify(event)}\n`;

    await this.vault.write(
      path,
      new TextEncoder().encode(next),
      file?.revision,
    );
  }
}

function parseSessionEvents(text: string, path: string): SessionEvent[] {
  const events: SessionEvent[] = [];

  for (const [index, line] of text.split("\n").entries()) {
    if (line.trim() === "") {
      continue;
    }

    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      throw new Error(`Invalid session log JSON at ${path}:${index + 1}`);
    }

    if (!isSessionEvent(value)) {
      throw new Error(
        `Invalid session event shape at ${path}:${index + 1}`,
      );
    }
    events.push(value);
  }

  return events;
}

function isSessionEvent(value: unknown): value is SessionEvent {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.id !== "string" || typeof value.at !== "string") {
    return false;
  }

  switch (value.type) {
    case "user_message":
      return typeof value.content === "string";

    case "assistant_message":
      return (
        typeof value.content === "string" &&
        (value.toolCalls === undefined ||
          Array.isArray(value.toolCalls))
      );

    case "tool_result":
      return (
        typeof value.toolCallId === "string" &&
        typeof value.toolName === "string" &&
        typeof value.content === "string" &&
        typeof value.isError === "boolean"
      );

    default:
      return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
