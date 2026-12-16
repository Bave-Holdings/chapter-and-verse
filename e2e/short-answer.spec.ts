import { expect, test } from "@playwright/test";

/**
 * A general policy question (backend presentation_status "short_answer") in a real
 * browser, with mocked API responses: the Game Plan's yellow card with the direct
 * answer first and no headings, and every inline citation showing its section code.
 */

const timestamp = "2026-12-08T08:00:00Z";
const agent = {
  key: "fha_handbook", slug: "fha", name: "FHA Handbook 4000.1", live: true, has_documents: true,
  document_count: 1, pages_ingested: 1886, total_pages: 1886, empty_title: "", empty_sub: "",
  placeholder: "Ask the FHA handbook agent", kb_label: "HUD 4000.1", chips: [],
};
const source = (index: number, section: string, page: number, kind = "guideline") => ({
  index, document_id: "hud", doc_name: "HUD 4000.1", page_number: page, section_id: section, sub_section_id: null,
  citation_url: kind === "guideline" ? `/api/v1/documents/hud/file#page=${page}` : "", kind,
});
const sources = [
  source(1, "II.D.3.g: Roof Covering", 859),
  source(10, "II.D.3.g: Roof Covering", 859),
  source(11, "II.A.3.a.ii(L): Repair Requirements", 211),
  source(12, "II.A.3.a.iii: Minimum Required Repairs", 221),
  source(13, "II.A.6.a.viii(B): Repair Completion Escrow Requirements", 402),
];
const answer = [
  "The roof must keep moisture out and have at least two years of remaining life. [1][10]",
  "",
  "- With less than two years left, the appraisal is subject to a professional roofer's inspection. [1]",
  "- Required repairs are completed before closing. [11][12]",
  "- Exception: a repair escrow only when the work cannot be finished before closing and the home is safe to live in. [12][13]",
  "",
  "*Based on HUD 4000.1. Not a credit decision.*",
].join("\n");

test("a policy question's short answer renders in the yellow card with traceable citations", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1200 });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/auth/")) {
      await route.fulfill({ json: { id: "user", full_name: "Test User", email: "lo@example.test", role: "user", created_at: timestamp } });
    } else if (path === "/api/v1/agents") {
      await route.fulfill({ json: [agent] });
    } else if (path === "/api/v1/chats" && request.method() === "POST") {
      await route.fulfill({ json: { id: "chat-1", user_id: "user", agent_key: agent.key, title: "Roof", created_at: timestamp, updated_at: timestamp } });
    } else if (path === "/api/v1/chats") {
      await route.fulfill({ json: [] });
    } else if (path.startsWith("/api/v1/chats/")) {
      await route.fulfill({ json: { id: "chat-1", user_id: "user", agent_key: agent.key, title: "Roof", created_at: timestamp, updated_at: timestamp, messages: [] } });
    } else if (path === "/api/v1/ask/stream") {
      const done = { status: "answered", answer, sources, presentation: null, analysis: { presentation_status: "short_answer" }, audit_id: "audit", message_id: "answer-1" };
      await route.fulfill({
        contentType: "text/event-stream",
        body: `event: sources\ndata: ${JSON.stringify({ sources })}\n\nevent: done\ndata: ${JSON.stringify(done)}\n\n`,
      });
    } else {
      await route.fulfill({ status: 404, json: { detail: `Unexpected ${path}` } });
    }
  });
  await page.goto("/category/fha");
  const composer = page.getByRole("textbox").last();
  await composer.fill("What does FHA require of a roof for the property to be eligible?");
  await composer.press("Enter");

  const card = page.getByRole("region", { name: "Answer" });
  await expect(card).toBeVisible();
  expect(await card.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe("rgb(254, 247, 214)");
  await expect(card.locator("h1, h2, h3")).toHaveCount(0);
  await expect(card).not.toContainText("Guidance");
  await expect(card).not.toContainText("Very workable");
  const first = card.locator(".cv-short__body > p").first();
  await expect(first).toContainText("The roof must keep moisture out");
  expect(Number.parseFloat(await first.evaluate((node) => getComputedStyle(node).fontSize))).toBeGreaterThan(18);

  const chips = card.getByRole("button", { name: /^Show source/ });
  await expect(chips).toHaveText(["II.D.3.g", "II.D.3.g", "II.A.3.a.ii(L)", "II.A.3.a.iii", "II.A.3.a.iii", "II.A.6.a.viii(B)"]);
  await expect(card).not.toContainText("1112");
  await card.screenshot({ path: "test-results/short-answer.png" });
});
