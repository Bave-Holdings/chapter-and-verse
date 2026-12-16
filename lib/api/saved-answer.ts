import { ApiError, chatsApi } from "./client";
import type { ChatDetail } from "./types";

/** How often to check the chat, and for how long, after an answer stream is cut. */
export const SAVED_ANSWER_POLL_MS = 10_000;
// The backend ends an answer after QA_STREAM_TIMEOUT_SECONDS (1000 s on production).
export const SAVED_ANSWER_WAIT_MS = 15 * 60_000;

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = () => {
      clearTimeout(timer);
      reject(new DOMException("The wait for the answer was cancelled.", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", aborted);
      resolve();
    }, ms);
    if (signal.aborted) aborted();
    else signal.addEventListener("abort", aborted, { once: true });
  });
}

/**
 * After an answer stream is cut, the server keeps answering and saves the answer
 * (or its error) to the chat. The question was saved before the stream started, so
 * the answer has arrived once the chat's last message is from the assistant.
 * Returns the chat with the answer, or null if none arrived in time.
 */
export async function waitForSavedAnswer(
  chatId: string,
  signal: AbortSignal,
  { pollMs = SAVED_ANSWER_POLL_MS, waitMs = SAVED_ANSWER_WAIT_MS } = {},
): Promise<ChatDetail | null> {
  const giveUpAt = Date.now() + waitMs;
  while (true) {
    try {
      const chat = await chatsApi.get(chatId, signal);
      if (chat.messages.at(-1)?.role === "assistant") return chat;
    } catch (cause) {
      if (signal.aborted) throw cause;
      // A brief network or server error is retried; a lost session or chat is not.
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) throw cause;
    }
    if (Date.now() + pollMs > giveUpAt) return null;
    await pause(pollMs, signal);
  }
}
