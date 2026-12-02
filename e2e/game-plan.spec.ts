import { expect, test, type Page } from "@playwright/test";

/**
 * Answer Format Spec (Nov 27, 2026) in a real browser, with mocked API responses:
 * the Game Plan layout renders in order, and a new chat sends its question to a
 * new chat id, never the previous borrower's.
 */

const timestamp = "2026-12-01T08:00:00Z";
const agent = {
  key: "fha_handbook", slug: "fha", name: "FHA Handbook 4000.1", live: true, has_documents: true,
  document_count: 1, pages_ingested: 1886, total_pages: 1886, empty_title: "", empty_sub: "",
  placeholder: "Ask the FHA handbook agent", kb_label: "HUD 4000.1", chips: [],
};

const sources = [
  { index: 1, document_id: "hud", doc_name: "HUD 4000.1", page_number: 210, section_id: "II.A.4.d.iii(G): Interested Party Contributions (TOTAL)", sub_section_id: null, citation_url: "/api/v1/documents/hud/file#page=210", kind: "guideline" },
  { index: 2, document_id: "hud", doc_name: "HUD 4000.1", page_number: 94, section_id: "II.A.1.b.iv(B)(5): Condominium Unit", sub_section_id: null, citation_url: "/api/v1/documents/hud/file#page=94", kind: "guideline" },
  { index: 3, document_id: "hud", doc_name: "HUD 4000.1", page_number: 205, section_id: "II.A.4.d.iii(F): Gifts (Personal and Equity) (TOTAL)", sub_section_id: null, citation_url: "/api/v1/documents/hud/file#page=205", kind: "guideline" },
];

const presentation = {
  format: "game_plan",
  answer_kind: "borrower_scenario",
  header: "Condo · 7% seller credit · Uncle's gift",
  status: "very_workable",
  headline: "This is a very workable scenario. A few tweaks and this deal moves forward.",
  plan: [
    { lead: "Confirm the condo", text: "our condo team checks FHA's approval list before anything else." },
    { lead: "Restructure the seller credit", text: "bring it to 6% and move the extra 1% to the price." },
    { lead: "Document the gift", text: "send our gift letter to the uncle and track the transfer." },
  ],
  items: [
    { name: "Condo approval", short_name: "Condo", badge: "action_needed", rule: "The unit must be in an FHA-approved project or qualify for a single-unit approval.", this_file: "The buyer is purchasing a condo unit.", easy_fix: "Our condo team checks the approval list and requests the HOA questionnaire and budget.", tip: "A detached site condo needs no project approval.", underwriter_practice: null, lender_discretion: null, source_ids: [2] },
    { name: "Seller credit", short_name: "Seller credit", badge: "action_needed", rule: "Seller contributions are capped at 6% of the price; anything above lowers the price used for the loan.", this_file: "The contract shows a 7% seller credit on a $300,000 price: $3,000 over the limit.", easy_fix: "The buyer's realtor amends the contract: the credit drops to 6% and the extra 1% becomes a price reduction.", tip: null, underwriter_practice: null, lender_discretion: null, source_ids: [1] },
    { name: "Uncle's gift", short_name: "Gift", badge: "paperwork", rule: "A family member, including an uncle, may give gift funds with a signed gift letter and a documented transfer.", this_file: "The buyer's uncle is giving $10,000.", easy_fix: "We send our gift letter for the uncle and the buyer to sign; title confirms the wire.", tip: null, underwriter_practice: null, lender_discretion: null, source_ids: [3] },
  ],
  next_steps: [
    { text: "Request the condo documents from the HOA", item: 1 },
    { text: "Have the buyer's realtor amend the seller credit to 6%", item: 2 },
    { text: "Send our gift letter to the uncle and buyer", item: 3 },
    { text: "Order the appraisal once the condo is confirmed", item: 1 },
  ],
  talking_points: [
    { item: 1, heading: "Condo", quote: "We're confirming your building is approved; your HOA will send us a short questionnaire." },
    { item: 2, heading: "Seller credit", quote: "Have your realtor move the extra 1% to a price reduction, which lowers your price." },
    { item: 3, heading: "Uncle's gift", quote: "We'll send a gift letter for you and your uncle to sign." },
  ],
  documents: [
    { document: "HOA questionnaire and budget, and anything else our condo guidelines require", provider: "HOA / management co.", item: 1 },
    { document: "Amended purchase contract", provider: "Buyer's realtor", item: 2 },
    { document: "Signed gift letter", provider: "The uncle", item: 3 },
    { document: "Proof of the gift transfer", provider: "Title", item: 3 },
  ],
  confirm_first: null,
  footer: "Assumes threshold eligibility (residency, occupancy, CAIVRS) is already confirmed. Based on HUD 4000.1. Not a credit decision.",
  citation_passages: [],
};

async function mockApi(page: Page) {
  const asked: Array<{ chat_id: string; question: string }> = [];
  let created = 0;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/auth/")) {
      await route.fulfill({ json: { id: "user", full_name: "Test User", email: "lo@example.test", role: "user", created_at: timestamp } });
    } else if (path === "/api/v1/agents") {
      await route.fulfill({ json: [agent] });
    } else if (path === "/api/v1/chats" && request.method() === "POST") {
      created += 1;
      await route.fulfill({ json: { id: `chat-${created}`, user_id: "user", agent_key: agent.key, title: `Scenario ${created}`, created_at: timestamp, updated_at: timestamp } });
    } else if (path === "/api/v1/chats") {
      await route.fulfill({ json: [] });
    } else if (path.startsWith("/api/v1/chats/")) {
      await route.fulfill({ json: { id: path.split("/").pop(), user_id: "user", agent_key: agent.key, title: "Chat", created_at: timestamp, updated_at: timestamp, messages: [] } });
    } else if (path === "/api/v1/ask/stream") {
      const body = request.postDataJSON();
      asked.push({ chat_id: body.chat_id, question: body.question });
      const done = { status: "answered", answer: "Markdown fallback [1].", sources, presentation, audit_id: "audit", message_id: `answer-${asked.length}` };
      await route.fulfill({
        contentType: "text/event-stream",
        body: `event: sources\ndata: ${JSON.stringify({ sources })}\n\nevent: presentation\ndata: ${JSON.stringify({ presentation })}\n\nevent: done\ndata: ${JSON.stringify(done)}\n\n`,
      });
    } else {
      await route.fulfill({ status: 404, json: { detail: `Unexpected ${path}` } });
    }
  });
  return asked;
}

test("the Game Plan answer renders in the spec's order and a new chat is a new borrower", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  const asked = await mockApi(page);
  await page.goto("/category/fha");

  const composer = page.getByRole("textbox").last();
  await composer.fill("Condo purchase, $300,000, 7% seller credit, uncle gifting $10,000. What do we need?");
  await composer.press("Enter");

  const answer = page.getByRole("article", { name: "Answer" });
  await expect(answer).toBeVisible();
  await expect(answer.locator("h3")).toHaveText([
    "The Game Plan", "Item details", "Next steps · in order", "Buyer talking points", "Documents checklist",
  ]);
  await expect(answer.getByText("Very workable", { exact: true })).toBeVisible();
  await expect(answer.locator(".cv-gp-plan__lines li")).toHaveCount(3);
  await expect(answer.locator(".cv-gp-card")).toHaveCount(3);
  await expect(answer.locator(".cv-gp-talk__block")).toHaveCount(3);
  await expect(answer).not.toContainText("Pending");
  await expect(answer.getByText("Assumes threshold eligibility")).toBeVisible();

  // Spec colors: yellow plan box, teal status, berry/blue item badges, black talking points.
  const color = (selector: string, property: string) =>
    answer.locator(selector).first().evaluate((node, prop) => getComputedStyle(node).getPropertyValue(prop), property);
  expect(await color(".cv-gp-plan", "background-color")).toBe("rgb(254, 247, 214)");
  expect(await color(".cv-gp-status", "background-color")).toBe("rgb(15, 118, 110)");
  expect(await color(".cv-gp-badge--action_needed", "background-color")).toBe("rgb(157, 23, 77)");
  expect(await color(".cv-gp-badge--paperwork", "background-color")).toBe("rgb(29, 78, 216)");
  expect(await color(".cv-gp-talk", "background-color")).toBe("rgb(15, 17, 21)");
  expect(Number.parseFloat(await color(".cv-gp-btn", "min-height"))).toBeGreaterThanOrEqual(44);

  // Tall viewports so the whole answer is visible above the composer.
  await page.setViewportSize({ width: 1400, height: 3200 });
  await answer.screenshot({ path: "test-results/game-plan-answer.png" });
  await page.setViewportSize({ width: 390, height: 6000 });
  await answer.screenshot({ path: "test-results/game-plan-answer-mobile.png" });
  await page.setViewportSize({ width: 1400, height: 1000 });

  // A new chat is a new borrower: the next question goes to a new chat id.
  await page.getByRole("button", { name: "New Question", exact: true }).click();
  await expect(page.getByRole("article", { name: "Answer" })).toHaveCount(0);
  await composer.fill("New borrower: 1962 home, roof needs repairs. Options?");
  await composer.press("Enter");
  await expect(page.getByRole("article", { name: "Answer" })).toBeVisible();
  expect(asked.map((item) => item.chat_id)).toEqual(["chat-1", "chat-2"]);
});
