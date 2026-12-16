import { ApiError } from "./client";
import type { AusFinding, StreamEvent } from "./types";

type StreamHandlers = {
  onEvent: (event: StreamEvent) => void;
};

function parseFrame(frame: string): StreamEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  if (!["status", "sources", "token", "presentation", "done", "error"].includes(event)) return null;
  return { event, data: JSON.parse(data.join("\n")) } as StreamEvent;
}

export async function parseSseStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: StreamHandlers["onEvent"],
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const parsed = parseFrame(frame);
        if (parsed) onEvent(parsed);
      }
      if (done) break;
    }
    if (buffer.trim()) {
      const parsed = parseFrame(buffer);
      if (parsed) onEvent(parsed);
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * "completed": the stream ended with a done or error event.
 * "interrupted": the stream was cut before either (a proxy time limit or a dropped
 * connection). The server keeps answering and saves the answer to the chat.
 */
export type StreamOutcome = "completed" | "interrupted";

export async function streamQuestion(
  question: string,
  chatId: string,
  handlers: StreamHandlers,
  signal?: AbortSignal,
  ausFinding?: AusFinding | null,
): Promise<StreamOutcome> {
  const response = await fetch("/api/v1/ask/stream", {
    method: "POST",
    credentials: "same-origin",
    headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
    // The AUS finding is sent only when the loan officer entered one.
    body: JSON.stringify({ question, chat_id: chatId, ...(ausFinding ? { aus_finding: ausFinding } : {}) }),
    signal,
  });

  if (!response.ok) {
    let body: { detail?: unknown } | undefined;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    const detail = typeof body?.detail === "string" ? body.detail : `Unable to stream an answer (${response.status}).`;
    throw new ApiError(detail, response.status, body);
  }
  if (!response.body) throw new ApiError("The answer stream was empty.", 502);

  let terminal = false;
  try {
    await parseSseStream(response.body, (event) => {
      if (event.event === "done" || event.event === "error") terminal = true;
      handlers.onEvent(event);
    });
  } catch (cause) {
    // A cancelled request stays a cancellation; a read that fails mid-stream is a cut.
    if (signal?.aborted || terminal) throw cause;
  }
  return terminal ? "completed" : "interrupted";
}
