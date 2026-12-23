import { describe, expect, it } from "vitest";
import {
  Session,
  SessionLog,
  type SessionEvent,
} from "@noesis/core";
import { MemoryVault } from "../src/index";

describe("SessionLog", () => {
  it("round-trips events through append-only JSONL", async () => {
    const vault = new MemoryVault();
    const log = new SessionLog(vault);
    let nextId = 0;
    const session = new Session({
      id: "session-1",
      now: () => "2026-12-24T00:00:00.000Z",
      nextId: () => `event-${++nextId}`,
    });

    const first = session.append({ type: "user_message", content: "hello" });
    const second = session.append({
      type: "assistant_message",
      content: "hi there",
    });
    await log.append(session.id, first);
    await log.append(session.id, second);

    const file = await vault.read(
      ".noesis/users/me/sessions/session-1.jsonl",
    );
    expect(file).not.toBeNull();
    expect(
      new TextDecoder().decode(file?.bytes).trim().split("\n"),
    ).toHaveLength(2);

    const loaded = await log.load("session-1");
    expect(loaded.id).toBe("session-1");
    expect(loaded.events).toEqual(session.events);
  });

  it("returns a new empty Session when no log exists", async () => {
    const log = new SessionLog(new MemoryVault());
    const loaded = await log.load("fresh");

    expect(loaded.id).toBe("fresh");
    expect(loaded.events).toEqual([]);
  });

  it("can keep appending after a reload", async () => {
    const vault = new MemoryVault();
    const log = new SessionLog(vault);
    let nextId = 0;
    const first = new Session({
      id: "session-2",
      now: () => "2026-12-24T00:00:00.000Z",
      nextId: () => `event-${++nextId}`,
    });
    await log.append(
      first.id,
      first.append({ type: "user_message", content: "one" }),
    );

    const loaded = await log.load("session-2");
    await log.append(
      loaded.id,
      loaded.append({ type: "assistant_message", content: "two" }),
    );

    const again = await log.load("session-2");
    expect(again.events.map((event) => event.content)).toEqual(["one", "two"]);
    expect(again.events[0]?.id).toBe("event-1");
    expect(new Set(again.events.map((event) => event.id)).size).toBe(2);
  });

  it("rejects invalid session ids and corrupt log lines", async () => {
    const vault = new MemoryVault();
    const log = new SessionLog(vault);

    expect(() => log.pathFor("../escape")).toThrow("Invalid session id");

    await vault.write(
      log.pathFor("bad"),
      new TextEncoder().encode("{not json}\n"),
    );
    await expect(log.load("bad")).rejects.toThrow(
      "Invalid session log JSON",
    );
  });

  it("does not hide invalid event shapes", async () => {
    const vault = new MemoryVault();
    const log = new SessionLog(vault);
    const event: SessionEvent = {
      id: "event-1",
      at: "2026-12-24T00:00:00.000Z",
      type: "user_message",
      content: "hello",
    };

    await log.append("session-3", event);
    const file = await vault.read(log.pathFor("session-3"));
    await vault.write(
      log.pathFor("bad-shape"),
      new TextEncoder().encode(
        `${JSON.stringify({ ...event, type: "nope" })}\n`,
      ),
      undefined,
    );

    expect(file).not.toBeNull();
    await expect(log.load("bad-shape")).rejects.toThrow(
      "Invalid session event shape",
    );
  });
});
