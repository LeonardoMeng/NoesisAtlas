import { describe, expect, it } from "vitest";
import {
  parseSseStream,
  SseAbortedError,
  SseIdleTimeoutError,
} from "../src/sse";
import { collect, streamFromText } from "./helpers";

describe("parseSseStream", () => {
  it("parses an event even when the byte stream is split mid-character", async () => {
    const text =
      'event: response.output_text.delta\n' +
      'data: {"type":"response.output_text.delta","delta":"Hello — world"}\n\n';

    const messages = await collect(parseSseStream(streamFromText(text, 5)));

    expect(messages).toEqual([
      {
        event: "response.output_text.delta",
        data: '{"type":"response.output_text.delta","delta":"Hello — world"}',
      },
    ]);
  });

  it("ignores comments, joins multiple data lines, and handles CRLF", async () => {
    const text =
      ": keep-alive\r\n" +
      "\r\n" +
      "event: note\r\n" +
      "data: first line\r\n" +
      "data: second line\r\n" +
      "ignored: field\r\n" +
      "\r\n";

    const messages = await collect(parseSseStream(streamFromText(text, 3)));

    expect(messages).toEqual([
      { event: "note", data: "first line\nsecond line" },
    ]);
  });

  it("dispatches a final event even if the stream has no trailing blank line", async () => {
    const text = 'event: done\ndata: {"type":"response.completed"}';

    const messages = await collect(parseSseStream(streamFromText(text)));

    expect(messages).toEqual([
      { event: "done", data: '{"type":"response.completed"}' },
    ]);
  });

  it("throws an idle timeout while waiting for the next message", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode('data: {"type":"first"}\n\n'),
        );
      },
    });
    const iterator = parseSseStream(stream, {
      idleTimeoutMs: 20,
    })[Symbol.asyncIterator]();

    const first = await iterator.next();
    expect(first.value).toEqual({
      event: "message",
      data: '{"type":"first"}',
    });

    const error = await iterator.next().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SseIdleTimeoutError);
  });

  it("aborts a pending read when its signal is aborted", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start() {
        // Never enqueue: the parser stays blocked on the next chunk.
      },
    });
    const controller = new AbortController();
    const pending = collect(
      parseSseStream(stream, {
        signal: controller.signal,
        idleTimeoutMs: 5_000,
      }),
    );

    setTimeout(() => controller.abort(), 10);

    const error = await pending.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SseAbortedError);
  });
});
