export interface SseMessage {
  event: string;
  data: string;
}

export interface SseStreamOptions {
  signal?: AbortSignal;
  /**
   * Max time to wait for the next SSE message (not for the whole request).
   * Comments and other non-message lines do not reset the timer.
   */
  idleTimeoutMs?: number;
}

export class SseAbortedError extends Error {
  constructor() {
    super("SSE stream aborted");
    this.name = "SseAbortedError";
  }
}

export class SseIdleTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`SSE idle timeout after ${timeoutMs}ms`);
    this.name = "SseIdleTimeoutError";
  }
}

/**
 * Minimal SSE parser for text/event-stream responses.
 *
 * It buffers bytes until a full line is available, joins multiple `data:`
 * lines with "\n", and dispatches a message on an empty line. Comments
 * (lines starting with ":") and unknown fields are ignored.
 */
export async function* parseSseStream(
  stream: ReadableStream<Uint8Array>,
  options: SseStreamOptions = {},
): AsyncIterable<SseMessage> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const { signal, idleTimeoutMs } = options;
  let buffer = "";
  let eventName = "";
  let dataLines: string[] = [];
  let finished = false;
  let deadline =
    idleTimeoutMs === undefined ? undefined : Date.now() + idleTimeoutMs;

  function processLine(line: string): SseMessage | undefined {
    if (line === "") {
      if (dataLines.length === 0) {
        eventName = "";
        return undefined;
      }

      const message: SseMessage = {
        event: eventName || "message",
        data: dataLines.join("\n"),
      };
      eventName = "";
      dataLines = [];
      return message;
    }

    if (line.startsWith(":")) {
      return undefined;
    }

    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    if (field === "event") {
      eventName = value;
    } else if (field === "data") {
      dataLines.push(value);
    }
    return undefined;
  }

  try {
    while (true) {
      if (signal?.aborted) {
        throw new SseAbortedError();
      }

      const { done, value } = await readChunk(
        reader,
        deadline,
        idleTimeoutMs,
        signal,
      );
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const nextLine = takeLine(buffer);
        if (!nextLine) {
          break;
        }
        buffer = nextLine.rest;
        const message = processLine(nextLine.line);
        if (message) {
          yield message;
          // The clock runs while we wait for the next message, not while the
          // consumer is handling the current one.
          deadline =
            idleTimeoutMs === undefined
              ? undefined
              : Date.now() + idleTimeoutMs;
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.length > 0) {
      // Make a trailing line (or trailing "\r") processable.
      buffer += "\n";
    }

    while (true) {
      const nextLine = takeLine(buffer);
      if (!nextLine) {
        break;
      }
      buffer = nextLine.rest;
      const message = processLine(nextLine.line);
      if (message) {
        yield message;
      }
    }

    const pending = processLine("");
    if (pending) {
      yield pending;
      deadline =
        idleTimeoutMs === undefined ? undefined : Date.now() + idleTimeoutMs;
    }
    finished = true;
  } finally {
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
        // The stream may already be closed; there is nothing left to cancel.
      }
    }
    reader.releaseLock();
  }
}

async function readChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  deadline: number | undefined,
  idleTimeoutMs: number | undefined,
  signal: AbortSignal | undefined,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal?.aborted) {
    throw new SseAbortedError();
  }

  return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function settle(next: () => void): void {
      if (settled) {
        return;
      }
      settled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      signal?.removeEventListener("abort", onAbort);
      next();
    }

    function onAbort(): void {
      void reader.cancel().catch(() => {});
      settle(() => reject(new SseAbortedError()));
    }

    signal?.addEventListener("abort", onAbort, { once: true });

    if (deadline !== undefined && idleTimeoutMs !== undefined) {
      timer = setTimeout(() => {
        void reader.cancel().catch(() => {});
        settle(() => reject(new SseIdleTimeoutError(idleTimeoutMs)));
      }, Math.max(0, deadline - Date.now()));
    }

    reader.read().then(
      (result) => settle(() => resolve(result)),
      (error: unknown) => settle(() => reject(error)),
    );
  });
}

function takeLine(
  buffer: string,
): { line: string; rest: string } | undefined {
  for (let index = 0; index < buffer.length; index++) {
    const character = buffer[index];
    if (character === "\n") {
      return {
        line: buffer.slice(0, index),
        rest: buffer.slice(index + 1),
      };
    }
    if (character === "\r") {
      if (index + 1 >= buffer.length) {
        // Could be the first half of "\r\n"; wait for the next chunk.
        return undefined;
      }
      const restStart = buffer[index + 1] === "\n" ? index + 2 : index + 1;
      return {
        line: buffer.slice(0, index),
        rest: buffer.slice(restStart),
      };
    }
  }
  return undefined;
}
