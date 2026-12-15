import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CitationSource, GamePlanPresentation } from "../../lib/api";
import { AnswerPresentationView } from "./answer-presentation";

const source: CitationSource = {
  index: 1,
  document_id: "doc-1",
  doc_name: "HUD 4000.1",
  page_number: 210,
  section_id: "II.A.4.d.iii(G): Interested Party Contributions (TOTAL)",
  sub_section_id: null,
  citation_url: "/api/v1/documents/doc-1/file#page=210",
};

const practice: CitationSource = {
  index: 2,
  document_id: "playbook",
  doc_name: "Intellence Underwriter Playbook",
  page_number: 0,
  section_id: "DTI on an automated approval",
  sub_section_id: null,
  kind: "practice",
};

/** The spec's own example: condo / 7% seller credit / uncle's gift. */
const plan: GamePlanPresentation = {
  format: "game_plan",
  answer_kind: "borrower_scenario",
  header: "Condo · 7% seller credit · Uncle's gift",
  status: "very_workable",
  headline: "This is a very workable scenario. A few tweaks and this deal moves forward.",
  plan: [
    { lead: "Confirm the condo", text: "our condo team checks the approval list." },
    { lead: "Restructure the seller credit", text: "bring it to 6% and move the extra 1% to the price." },
    { lead: "Document the gift", text: "send our gift letter to the uncle." },
  ],
  items: [
    {
      name: "Condo approval", short_name: "Condo", badge: "action_needed",
      rule: "The unit must be in an approved project or get a single-unit approval.",
      this_file: "The buyer is purchasing a condo.",
      easy_fix: "Our condo team checks the approval list and collects the HOA questionnaire.",
      tip: "A detached site condo needs no project approval.",
      source_ids: [1],
    },
    {
      name: "Seller credit", short_name: "Seller credit", badge: "action_needed",
      rule: "Seller contributions are capped at 6% of the price.",
      this_file: "The contract has a 7% seller credit.",
      easy_fix: "The buyer's realtor amends the contract to 6% and moves the extra 1% to the price.",
      underwriter_practice: "With a TOTAL Accept/Approve (run through DU or LPA), FHA sets no fixed DTI cap.",
      lender_discretion: "The lender decides whether to accept a repair credit.",
      source_ids: [1, 2],
    },
    {
      name: "Uncle's gift", short_name: "Gift", badge: "paperwork",
      rule: "A family member may give gift funds.",
      this_file: "The buyer's uncle is giving $10,000.",
      easy_fix: "Send our gift letter for the uncle and the buyer to sign.",
      source_ids: [1],
    },
  ],
  next_steps: [
    { text: "Request the condo documents", item: 1 },
    { text: "Have the realtor amend the seller credit", item: 2 },
    { text: "Send the gift letter", item: 3 },
  ],
  talking_points: [
    { item: 1, heading: "Condo", quote: "We're confirming your building is approved." },
    { item: 2, heading: "Seller credit", quote: "Have your realtor move the extra 1% to a price reduction." },
    { item: 3, heading: "Uncle's gift", quote: "We'll send a gift letter for you and your uncle to sign." },
  ],
  documents: [
    { document: "HOA questionnaire and budget", provider: "HOA / management co.", item: 1 },
    { document: "Amended purchase contract", provider: "Buyer's realtor", item: 2 },
    { document: "Signed gift letter", provider: "The uncle", item: 3 },
    { document: "Letter of explanation: Employment gap", provider: "Borrower", item: null, detail: "Covers the dates." },
  ],
  confirm_first: "Is the condo on FHA's approved list?",
  footer: "Assumes threshold eligibility (residency, occupancy, CAIVRS) is already confirmed. Based on HUD 4000.1. Not a credit decision.",
};

describe("Game Plan answer layout", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders every section in the spec's order, with the same item count everywhere", () => {
    const { container } = render(<AnswerPresentationView presentation={plan} sources={[source, practice]} />);
    const article = screen.getByRole("article", { name: "Answer" });

    expect(within(article).getByText(plan.header)).toBeInTheDocument();
    const titles = Array.from(article.querySelectorAll("h3")).map((node) => node.textContent);
    expect(titles).toEqual(["Guidance", "Item details", "Next steps · in order", "Borrower talking points", "Documents checklist"]);
    expect(within(screen.getByRole("navigation", { name: "Jump to section" })).getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Guidance", "Item Details", "Next Steps", "Borrower Talking Points", "Documents Checklist", "Confirm first"]);

    // Lead with the plan, not a status: the badge is one of the spec's three values.
    expect(screen.getByText("Very workable")).toHaveClass("cv-gp-status--very_workable");
    expect(article).not.toHaveTextContent(/Pending|Eligibility Outlook|Verdict/);
    expect(screen.getByText(plan.headline)).toBeInTheDocument();
    expect(screen.getByText("Here's how it plays out:")).toBeInTheDocument();

    expect(container.querySelectorAll(".cv-gp-plan__lines li")).toHaveLength(3);
    expect(container.querySelectorAll(".cv-gp-card")).toHaveLength(3);
    expect(container.querySelectorAll(".cv-gp-talk__block")).toHaveLength(3);
    expect(screen.getByText("Restructure the seller credit:")).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "1 · Condo approval" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "3 · Uncle's gift" })).toBeInTheDocument();
    expect(screen.getAllByText("Action needed")).toHaveLength(2);
    expect(screen.getAllByText("Paperwork").length).toBeGreaterThan(0);

    expect(screen.getByText("Is the condo on FHA's approved list?")).toBeInTheDocument();
    expect(screen.getByText(plan.footer)).toHaveClass("cv-gp-footer");
  });

  it("shows item rows in order, with labeled practice and lender-discretion rows and citations as chips", () => {
    const onCitationSelect = vi.fn();
    render(<AnswerPresentationView presentation={plan} sources={[source, practice]} onCitationSelect={onCitationSelect} />);
    const card = screen.getByRole("heading", { name: "2 · Seller credit" }).closest(".cv-gp-card") as HTMLElement;
    expect(Array.from(card.querySelectorAll("dt")).map((node) => node.textContent))
      .toEqual(["Rule", "This file", "What to do", "Underwriter practice", "Lender discretion"]);
    expect(card).not.toHaveTextContent(/\[\d+\]/);

    const chips = within(card).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "II.A.4.d.iii(G): Interested Party Contributions (TOTAL)",
      "Underwriter practice · DTI on an automated approval",
    ]);
    fireEvent.click(chips[0]);
    expect(onCitationSelect).toHaveBeenCalledWith(source, expect.arrayContaining([source, practice]));
  });

  it("shows an exception after What to do, labeled, only when the card has one", () => {
    // Client, 2026-12-08: the rule, what fails, the normal fix, and only then the exceptions.
    const withException = {
      ...plan,
      items: plan.items.map((item, index) => index === 0
        ? { ...item, exception: "A repair escrow only when the work cannot be finished before closing." }
        : item),
    };
    render(<AnswerPresentationView presentation={withException} sources={[source, practice]} />);
    const first = screen.getByRole("heading", { name: "1 · Condo approval" }).closest(".cv-gp-card") as HTMLElement;
    const labels = Array.from(first.querySelectorAll("dt")).map((node) => node.textContent);
    expect(labels.indexOf("Exception")).toBe(labels.indexOf("What to do") + 1);
    const second = screen.getByRole("heading", { name: "2 · Seller credit" }).closest(".cv-gp-card") as HTMLElement;
    expect(Array.from(second.querySelectorAll("dt")).map((node) => node.textContent)).not.toContain("Exception");
  });

  it("keeps next-step progress, copies the script and the document list, and emails the buyer", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
    const onUiStateChange = vi.fn();
    render(<AnswerPresentationView
      presentation={plan}
      sources={[source]}
      uiState={{ completed_step_ids: [], checked_document_ids: [] }}
      onUiStateChange={onUiStateChange}
    />);

    fireEvent.click(screen.getByLabelText("Request the condo documents"));
    expect(onUiStateChange).toHaveBeenCalledWith({ completed_step_ids: ["step-0"], checked_document_ids: [] });

    fireEvent.click(screen.getByRole("button", { name: "Copy script" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining(
      'Seller credit: "Have your realtor move the extra 1% to a price reduction."')));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy list" }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining(
      "- Signed gift letter (from The uncle; item 3 · Gift)")));

    const email = screen.getByRole("link", { name: "Email list to buyer" });
    expect(email.getAttribute("href")).toContain("mailto:?subject=");
    expect(decodeURIComponent(email.getAttribute("href") ?? "")).toContain("Amended purchase contract (from Buyer's realtor; item 2 · Seller credit)");
  });

  it("tags every document with its item badge and provider", () => {
    render(<AnswerPresentationView presentation={plan} sources={[source]} />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Document", "From", "Item"]);
    const row = within(table).getByText("Signed gift letter").closest("tr") as HTMLElement;
    expect(within(row).getByText("The uncle")).toBeInTheDocument();
    expect(within(row).getByText("3 · Gift")).toHaveClass("cv-gp-badge--paperwork");
    const letter = within(table).getByText("Letter of explanation: Employment gap").closest("tr") as HTMLElement;
    expect(within(letter).getByText("Covers the dates.")).toBeInTheDocument();
    expect(within(letter).getByText("File")).toBeInTheDocument();
  });

  it("keeps a single-issue policy answer to one plan line and one card, without buyer sections", () => {
    const simple: GamePlanPresentation = {
      ...plan,
      answer_kind: "simple",
      header: "Seller credit limit",
      plan: [plan.plan[1]],
      items: [{ ...plan.items[1], underwriter_practice: null, lender_discretion: null }],
      next_steps: [],
      talking_points: [],
      documents: [],
      confirm_first: null,
      footer: "Based on HUD 4000.1. Not a credit decision.",
    };
    const { container } = render(<AnswerPresentationView presentation={simple} sources={[source]} />);
    expect(container.querySelectorAll(".cv-gp-card")).toHaveLength(1);
    expect(screen.getByText("Applies when")).toBeInTheDocument();
    expect(screen.queryByText("Borrower talking points")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Jump to section" })).not.toBeInTheDocument();
    expect(screen.getByText("Based on HUD 4000.1. Not a credit decision.")).toBeInTheDocument();
  });

  it("uses berry for a deal that needs changes and never a rejection color", () => {
    render(<AnswerPresentationView presentation={{ ...plan, status: "workable_with_changes" as const }} sources={[source]} />);
    expect(screen.getByText("Workable with changes")).toHaveClass("cv-gp-status--workable_with_changes");
  });

  it("labels each item by its downside, including a rule lookup and a wait", () => {
    const badges = ["met", "wait", "at_risk", "change_needed", "no_path"] as const;
    const labels = ["Meets the rule", "Wait", "At risk", "Change needed", "No path"];
    const items = badges.map((badge, index) => ({ ...plan.items[0], name: `Item ${index + 1}`, badge }));
    const { container } = render(<AnswerPresentationView
      presentation={{ ...plan, status: "needs_review" as const, items, plan: items.map(() => plan.plan[0]) }}
      sources={[source]} />);
    const shown = Array.from(container.querySelectorAll(".cv-gp-card .cv-gp-badge"));
    expect(shown.map((badge) => badge.textContent)).toEqual(labels);
    badges.forEach((badge, index) => expect(shown[index]).toHaveClass(`cv-gp-badge--${badge}`));
    expect(screen.queryByText("Paperwork", { selector: ".cv-gp-card .cv-gp-badge" })).not.toBeInTheDocument();
  });
});
