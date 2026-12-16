import { describe, expect, it, vi } from "vitest";

import { parseSseStream, streamQuestion } from "./stream";
import type { StreamEvent } from "./types";

function chunkedStream(chunks: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
}

describe("parseSseStream", () => {
  it("parses CRLF frames split across arbitrary network chunks", async () => {
    const events: StreamEvent[] = [];
    await parseSseStream(chunkedStream([
      "event: sta",
      "tus\r\ndata: {\"message\":\"Searching\"}\r\n\r",
      "\nevent: token\ndata: {\"text\":\"Hel",
      "lo\"}\n\nevent: done\ndata: {\"status\":\"answered\",\"answer\":\"Hello\"}\n\n",
    ]), (event) => events.push(event));

    expect(events).toEqual([
      { event: "status", data: { message: "Searching" } },
      { event: "token", data: { text: "Hello" } },
      { event: "done", data: { status: "answered", answer: "Hello" } },
    ]);
  });

  it("supports multiline data and ignores comments and unknown events", async () => {
    const events: StreamEvent[] = [];
    await parseSseStream(chunkedStream([
      ": heartbeat\n\nevent: other\ndata: {}\n\n",
      "event: token\ndata: {\"text\":\ndata: \"ok\"}\n\n",
    ]), (event) => events.push(event));
    expect(events).toEqual([{ event: "token", data: { text: "ok" } }]);
  });

  it("parses a presentation frame without requiring token events", async () => {
    const events: StreamEvent[] = [];
    const presentation = {
      scope: { label: "Mortgage", detail: "Guide", not_found: false },
      verdict: { type: "clear", kicker: "Verdict", text: "Yes", reason: "Allowed", source_ids: [1] },
      borrower_script: null,
      key_callout: null,
      statuses: [],
      steps: [],
      plan_b: [],
      easiest_fix: null,
      donts: [],
      documents: [],
      next_fact_needed: null,
      verify_line: null,
    } as const;

    await parseSseStream(chunkedStream([
      `event: presentation\ndata: ${JSON.stringify({ presentation })}\n\n`,
      "event: done\ndata: {\"status\":\"answered\"}\n\n",
    ]), (event) => events.push(event));

    expect(events).toEqual([
      { event: "presentation", data: { presentation } },
      { event: "done", data: { status: "answered" } },
    ]);
  });
});

describe("streamQuestion", () => {
  it("posts the chat-scoped payload and surfaces an SSE error on HTTP 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      chunkedStream(["event: error\ndata: {\"status\":\"error\",\"error\":\"model failed\"}\n\n"]),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    )));
    const events: StreamEvent[] = [];
    await streamQuestion("Question", "chat-1", { onEvent: (event) => events.push(event) });

    expect(fetch).toHaveBeenCalledWith("/api/v1/ask/stream", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ question: "Question", chat_id: "chat-1" }),
    }));
    expect(events[0]).toEqual({ event: "error", data: { status: "error", error: "model failed" } });
  });

  it("adds the AUS finding only when one was entered", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(
      chunkedStream(["event: done\ndata: {\"status\":\"answered\"}\n\n"]),
      { status: 200 },
    ))));
    await streamQuestion("Question", "chat-1", { onEvent: () => undefined }, undefined, "refer");
    expect(fetch).toHaveBeenLastCalledWith("/api/v1/ask/stream", expect.objectContaining({
      body: JSON.stringify({ question: "Question", chat_id: "chat-1", aus_finding: "refer" }),
    }));
    await streamQuestion("Question", "chat-1", { onEvent: () => undefined }, undefined, null);
    expect(fetch).toHaveBeenLastCalledWith("/api/v1/ask/stream", expect.objectContaining({
      body: JSON.stringify({ question: "Question", chat_id: "chat-1" }),
    }));
  });

  it("reports a completed stream when it ends with a terminal event", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      chunkedStream(["event: done\ndata: {\"status\":\"answered\"}\n\n"]),
      { status: 200 },
    )));
    await expect(streamQuestion("Question", "chat-1", { onEvent: () => undefined })).resolves.toBe("completed");
  });

  it("reports an interrupted stream, not an error, when it closes without a terminal event", async () => {
    // A proxy time limit closes the stream; the server still saves the answer to the chat.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      chunkedStream(["event: token\ndata: {\"text\":\"partial\"}\n\n"]),
      { status: 200 },
    )));
    const events: StreamEvent[] = [];
    await expect(streamQuestion("Question", "chat-1", { onEvent: (event) => events.push(event) })).resolves.toBe("interrupted");
    expect(events.map((event) => event.event)).toEqual(["token"]);
  });

  it("reports an interrupted stream when the connection fails mid-answer", async () => {
    const encoder = new TextEncoder();
    const failing = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("event: status\ndata: {\"message\":\"Searching\"}\n\n"));
        controller.error(new TypeError("network error"));
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(failing, { status: 200 })));
    await expect(streamQuestion("Question", "chat-1", { onEvent: () => undefined })).resolves.toBe("interrupted");
  });

  it("keeps a cancelled request a cancellation", async () => {
    const controller = new AbortController();
    const failing = new ReadableStream<Uint8Array>({
      start(stream) {
        controller.abort();
        stream.error(new DOMException("Aborted", "AbortError"));
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(failing, { status: 200 })));
    await expect(streamQuestion("Question", "chat-1", { onEvent: () => undefined }, controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});
