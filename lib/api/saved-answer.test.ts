import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./client";
import { waitForSavedAnswer } from "./saved-answer";
import type { ChatDetail, ChatMessage } from "./types";

const created_at = "2026-12-16T16:46:12Z";

function message(id: string, role: string, content: string, status: string | null): ChatMessage {
  return {
    id, chat_id: "chat-1", role, content, status, sources: [], analysis: null, audit_id: null,
    created_at, presentation: null, ui_state: { completed_step_ids: [], checked_document_ids: [] },
  };
}

const question = message("q", "user", "Long scenario", null);
const answer = message("a", "assistant", "Saved answer", "answered");

function chatWith(...messages: ChatMessage[]): ChatDetail {
  return {
    id: "chat-1", user_id: "user-1", agent_key: "fha_handbook", title: "Chat",
    created_at, updated_at: created_at, messages,
  };
}

function reply(status: number, body: unknown) {
  return () => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

/** fetch answers with each reply once, then keeps answering with the last one. */
function stubFetch(...replies: Array<() => Promise<Response>>) {
  const fetch = vi.fn();
  replies.forEach((next, index) => {
    if (index === replies.length - 1) fetch.mockImplementation(next);
    else fetch.mockImplementationOnce(next);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const fast = { pollMs: 1, waitMs: 1_000 };

describe("waitForSavedAnswer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("checks the chat until its last message is the saved answer", async () => {
    const fetch = stubFetch(reply(200, chatWith(question)), reply(200, chatWith(question)), reply(200, chatWith(question, answer)));
    const chat = await waitForSavedAnswer("chat-1", new AbortController().signal, fast);
    expect(chat?.messages.at(-1)?.content).toBe("Saved answer");
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledWith("/api/v1/chats/chat-1", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it("returns null when no answer arrives in time", async () => {
    stubFetch(reply(200, chatWith(question)));
    await expect(waitForSavedAnswer("chat-1", new AbortController().signal, { pollMs: 1, waitMs: 20 }))
      .resolves.toBeNull();
  });

  it("retries a brief server error", async () => {
    stubFetch(reply(502, { detail: "Bad gateway" }), reply(200, chatWith(question, answer)));
    await expect(waitForSavedAnswer("chat-1", new AbortController().signal, fast)).resolves.not.toBeNull();
  });

  it("stops on a lost session", async () => {
    const fetch = stubFetch(reply(401, { detail: "Not authenticated" }));
    const error = await waitForSavedAnswer("chat-1", new AbortController().signal, fast).catch((cause) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops waiting when cancelled", async () => {
    const fetch = stubFetch(reply(200, chatWith(question)));
    const controller = new AbortController();
    const waiting = waitForSavedAnswer("chat-1", controller.signal, { pollMs: 60_000, waitMs: 120_000 });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
  });
});
