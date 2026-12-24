import {
  buildInstructions,
  computeMastery,
  createLearningContextTool,
  createPoint,
  createRecordEvidenceTool,
  EvidenceLog,
  globalPromptRules,
  loadAllEvidence,
  loadEvidenceHistory,
  loadPoints,
  openMisconceptions,
  retractEvidence,
  runTurn,
  SessionLog,
  ToolRegistry,
  type EvidenceHistory,
  type Language,
  type Point,
  type PointMastery,
  type RetractArgs,
  type SessionEvent,
  type Vault,
} from "@noesis/core";
import type { ChatSummary, ChatUpdate, PendingEdit, TurnOutcome } from "@noesis/ui/chat/client";
import type { VaultNotes } from "@noesis/ui/notes/vault-notes";
import type { Model } from "./model";
import { createProposeTool, createReadTools, NOTE_RULES } from "./note-tools";

const TITLE_CHARS = 60;

export interface ChatOptions {
  vault: Vault;
  notes: VaultNotes;
  model: Model | null;
  deviceId: string;
  /** Read at every turn, so a new choice applies from the next message. */
  language: () => Language;
  /** What the learner wants the tutor to do in every chat. Also read at every turn. */
  globalPrompt: () => string;
  onUpdate: (chatId: string, update: ChatUpdate) => void;
}

/** Runs the tutor for one open folder. Its records live in the vault. */
export class Chat {
  private readonly options: ChatOptions;
  private readonly vault: Vault;
  private readonly sessions: SessionLog;
  private readonly evidence: EvidenceLog;
  private running: AbortController | null = null;
  /** The edit the running turn waits on. */
  private pending: { id: string; decide: (accepted: boolean) => void } | null = null;

  constructor(options: ChatOptions) {
    this.options = options;
    this.vault = learningRecordsOnly(options.vault);
    this.sessions = new SessionLog(this.vault);
    this.evidence = new EvidenceLog(this.vault, options.deviceId);
  }

  async list(): Promise<ChatSummary[]> {
    const chats: ChatSummary[] = [];
    for (const id of await this.sessions.list()) {
      try {
        const { events } = await this.sessions.load(id);
        const first = events.find((event) => event.type === "user_message");
        const last = events.at(-1);
        if (first && last) {
          chats.push({ id, title: first.content.slice(0, TITLE_CHARS), updatedAt: last.at });
        }
      } catch (error) {
        // One damaged log must not hide every other chat.
        console.error("[chat]", error);
      }
    }
    return chats.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async open(chatId: string): Promise<readonly SessionEvent[]> {
    return (await this.sessions.load(chatId)).events;
  }

  points(): Promise<Point[]> {
    return loadPoints(this.vault);
  }

  async mastery(): Promise<PointMastery[]> {
    const [points, evidence] = await Promise.all([this.points(), loadAllEvidence(this.vault)]);
    const now = new Date();
    return points.map((point) => computeMastery(point.id, evidence, now));
  }

  /** For the evidence page, so also what was retracted. */
  history(): Promise<EvidenceHistory> {
    return loadEvidenceHistory(this.vault);
  }

  async retract(args: RetractArgs): Promise<void> {
    await retractEvidence(this.vault, this.evidence, args);
  }

  createPoint(title: string): Promise<Point> {
    return createPoint(this.vault, title);
  }

  stop(): void {
    this.running?.abort();
    this.pending?.decide(false);
  }

  decideEdit(id: string, accepted: boolean): void {
    if (this.pending?.id === id) {
      this.pending.decide(accepted);
    }
  }

  private async ask(chatId: string, edit: PendingEdit): Promise<boolean> {
    if (this.running?.signal.aborted) {
      return false;
    }
    try {
      return await new Promise<boolean>((decide) => {
        this.pending = { id: edit.id, decide };
        this.options.onUpdate(chatId, { type: "edit_proposed", edit });
      });
    } finally {
      this.pending = null;
    }
  }

  async send(chatId: string, text: string): Promise<TurnOutcome> {
    const { model, notes, language, globalPrompt, onUpdate } = this.options;
    if (!model) {
      return { status: "failed", message: "No model is configured" };
    }
    // Turns append to the same evidence file, so they must not overlap.
    if (this.running) {
      return { status: "failed", message: "Another turn is still running" };
    }

    const controller = new AbortController();
    this.running = controller;
    try {
      const session = await this.sessions.load(chatId);
      const points = await this.points();
      const misconceptions = openMisconceptions(await loadAllEvidence(this.vault));
      const tools = new ToolRegistry();
      for (const tool of createReadTools(notes)) {
        tools.register(tool);
      }
      tools.register(
        createProposeTool({
          notes,
          vault: this.options.vault,
          ask: (edit) => this.ask(chatId, edit),
        }),
      );
      // Evidence must refer to a point, so without points these tools have nothing to work on.
      if (points.length > 0) {
        tools.register(
          createLearningContextTool({ points, loadEvidence: () => loadAllEvidence(this.vault) }),
        );
        tools.register(
          createRecordEvidenceTool({
            session,
            evidenceLog: this.evidence,
            points,
            loadEvidence: () => loadAllEvidence(this.vault),
          }),
        );
      }

      for await (const event of runTurn({
        model: model.provider,
        session,
        userInput: text,
        instructions: [
          buildInstructions(points, misconceptions, language()),
          NOTE_RULES,
          globalPromptRules(globalPrompt()),
        ]
          .filter(Boolean)
          .join("\n\n"),
        tools,
        signal: controller.signal,
        onSessionEvent: async (stored) => {
          await this.sessions.append(chatId, stored);
          onUpdate(chatId, { type: "event", event: stored });
        },
      })) {
        if (event.type === "assistant_text_delta") {
          onUpdate(chatId, { type: "text_delta", text: event.text });
        }
      }
      return { status: "completed" };
    } catch (error) {
      if (controller.signal.aborted) {
        return { status: "stopped" };
      }
      console.error("[chat]", error);
      return {
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      };
    } finally {
      this.running = null;
    }
  }
}

/** A vault that can be written only under `.noesis`, so keeping records never changes a note. */
export function learningRecordsOnly(vault: Vault): Vault {
  const check = (path: string): void => {
    if (!path.startsWith(".noesis/")) {
      throw new Error(`Not a learning record: ${path}`);
    }
  };
  return {
    read: (path) => vault.read(path),
    list: (dir) => vault.list(dir),
    write: async (path, bytes, ifRevision) => {
      check(path);
      return vault.write(path, bytes, ifRevision);
    },
    delete: async (path) => {
      check(path);
      await vault.delete(path);
    },
    rename: async (from, to) => {
      check(from);
      check(to);
      await vault.rename(from, to);
    },
  };
}
