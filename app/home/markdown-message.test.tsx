import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MarkdownMessage } from "./markdown-message";

const source = {
  index: 1,
  document_id: "doc-1",
  doc_name: "Guide.pdf",
  page_number: 12,
  section_id: "A2-1-01",
  sub_section_id: null,
  citation_url: "/api/v1/documents/doc-1/file#page=12",
};
const uncitedSource = {
  ...source,
  index: 2,
  document_id: "doc-2",
  doc_name: "Uncited.pdf",
  citation_url: "/api/v1/documents/doc-2/file#page=8",
  page_number: 8,
};

describe("MarkdownMessage", () => {
  it("renders GFM tables without interpreting raw HTML", () => {
    render(<MarkdownMessage content={"| Rule | Value |\n| --- | --- |\n| LTV | 80% |\n\n<script>alert(1)</script>"} sources={[]} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });

  it("selects numeric citations without navigating and highlights the matching source", () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const select = vi.fn();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<MarkdownMessage content="See the rule [1]." sources={[source, uncitedSource]} onCitationSelect={select} />);
    fireEvent.click(screen.getByRole("button", { name: "Show source 1" }));
    const sourceButton = screen.getByRole("button", { name: "A2-1-01" });
    expect(sourceButton.className).toMatch(/highlightedSource/);
    expect(select).toHaveBeenCalledWith(source, [source]);
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Uncited\.pdf/i })).not.toBeInTheDocument();
    expect(scroll).toHaveBeenCalled();
  });

  it("shows the section code on each inline citation and one chip per section in a run", () => {
    // Client, 2026-12-08: "[11][12]" showed as "1112", which could not be traced to a section.
    const roof = { ...source, index: 1, section_id: "II.D.3.g: Roof Covering", page_number: 859 };
    const roofAgain = { ...roof, index: 10 };
    const repairs = { ...source, index: 11, section_id: "II.A.3.a.ii(L): Repair Requirements", page_number: 211 };
    const practice = { ...source, index: 15, section_id: null, title: "Repairs and property condition", kind: "practice", citation_url: "", page_number: 0 };
    render(<MarkdownMessage content="The roof needs two years of life [1][10][11]. Seller fixes first [15]." sources={[roof, roofAgain, repairs, practice]} />);
    const chips = screen.getAllByRole("button", { name: /^Show source/ });
    expect(chips.map((chip) => chip.textContent)).toEqual(["II.D.3.g", "II.A.3.a.ii(L)", "Underwriter practice"]);
    expect(chips[0]).toHaveAttribute("title", "II.D.3.g: Roof Covering");
    expect(document.body.textContent).not.toMatch(/11011|1011/);
  });

  it("renders a short answer in the yellow card with the direct answer first and no headings", () => {
    render(<MarkdownMessage shortAnswer content={"FHA looks at the most recent two years. [1]\n\n- Gaps over six months need six months back at work. [1]\n\n*Based on HUD 4000.1. Not a credit decision.*"} sources={[source]} />);
    const card = screen.getByRole("region", { name: "Answer" });
    expect(card.className).toContain("cv-gp-plan");
    expect(card.querySelector(".cv-short__body > p")?.textContent).toMatch(/^FHA looks at the most recent two years\./);
    expect(card.querySelector("h1, h2, h3")).toBeNull();
    expect(screen.queryByText(/Guidance|The Game Plan|Very workable/)).not.toBeInTheDocument();
  });

  it("does not render a source list when the answer has no citations", () => {
    render(<MarkdownMessage content="The answer does not cite a document." sources={[source]} />);
    expect(screen.queryByLabelText("Sources")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guide\.pdf/i })).not.toBeInTheDocument();
  });
});
