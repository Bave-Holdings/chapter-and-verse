"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { distinctSources, sourcesBySection } from "./citation-label";
import { Citations, collectSourceIds } from "./citation-chips";

import type {
  AnswerUiState,
  CitationSource,
  GamePlanPresentation,
  GamePlanStatus,
  ItemBadge,
} from "../../lib/api";

/**
 * Chapter & Verse Answer Format Spec (Nov 27, 2026).
 *
 * Sections, in order: header line, section links, Guidance (yellow),
 * Item Details (white cards), Next Steps (checklist), Borrower Talking Points
 * (black), Documents Checklist (table), Confirm first (light blue), footer.
 * The first three are for the loan officer; talking points and documents are
 * buyer-facing. Item numbers tie every section together.
 */

type GamePlanAnswerProps = {
  presentation: GamePlanPresentation;
  sources: CitationSource[];
  uiState?: AnswerUiState;
  onUiStateChange?: (state: AnswerUiState) => void;
  onCitationSelect?: (source: CitationSource, visibleSources: CitationSource[]) => void;
};

const EMPTY_UI_STATE: AnswerUiState = { completed_step_ids: [], checked_document_ids: [] };

const STATUS_LABELS: Record<GamePlanStatus, string> = {
  very_workable: "Very workable",
  workable_with_changes: "Workable with changes",
  needs_review: "Needs review",
};

// Each item's badge says what it means for the deal, judged by its downside; the status
// above follows the worst one (the backend sets it).
const BADGE_LABELS: Record<ItemBadge, string> = {
  met: "Meets the rule",
  paperwork: "Paperwork",
  action_needed: "Action needed",
  wait: "Wait",
  at_risk: "At risk",
  change_needed: "Change needed",
  no_path: "No path",
};

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="cv-gp-icon">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function Row({ label, children, tone }: { label: string; children: string | null | undefined; tone?: string }) {
  if (!children) return null;
  return <div className={`cv-gp-row${tone ? ` cv-gp-row--${tone}` : ""}`}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>;
}

function SectionLabel({ id, tone, children }: { id: string; tone: string; children: string }) {
  return <h3 className={`cv-gp-label cv-gp-label--${tone}`} id={id}>
    <span className="cv-gp-dot" aria-hidden="true" />{children}
  </h3>;
}

export function GamePlanAnswer({
  presentation,
  sources,
  uiState = EMPTY_UI_STATE,
  onUiStateChange,
  onCitationSelect,
}: GamePlanAnswerProps) {
  const reactId = useId();
  const anchor = `cv-gp-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [localState, setLocalState] = useState<AnswerUiState>(uiState);
  const [copied, setCopied] = useState<"script" | "documents" | null>(null);
  const [selectedSource, setSelectedSource] = useState<number | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const byIndex = useMemo(() => sourcesBySection(sources), [sources]);
  const allSourceIds = useMemo(() => collectSourceIds(presentation.items), [presentation.items]);
  const visibleSources = useMemo(() => distinctSources(allSourceIds, byIndex), [allSourceIds, byIndex]);
  const state = onUiStateChange ? uiState : localState;
  const completed = new Set(state.completed_step_ids);
  const scenario = presentation.answer_kind === "borrower_scenario";
  const items = presentation.items;
  const itemLabel = (number?: number | null) => {
    const item = number ? items[number - 1] : undefined;
    return item ? `${number} · ${item.short_name}` : null;
  };

  const sections = [
    ["plan", "Guidance"],
    ["items", "Item Details"],
    presentation.next_steps.length > 0 && ["steps", "Next Steps"],
    presentation.talking_points.length > 0 && ["talk", "Borrower Talking Points"],
    presentation.documents.length > 0 && ["docs", "Documents Checklist"],
    presentation.confirm_first && ["confirm", "Confirm first"],
  ].filter((section): section is string[] => Boolean(section));

  function toggleStep(id: string) {
    const ids = new Set(state.completed_step_ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    const next = { ...state, completed_step_ids: [...ids] };
    setLocalState(next);
    onUiStateChange?.(next);
  }

  async function copyText(text: string, target: "script" | "documents") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(target);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  function openSource(source: CitationSource) {
    setSelectedSource(source.index);
    onCitationSelect?.(source, visibleSources);
  }

  const script = presentation.talking_points
    .map((point) => `${point.heading}: "${point.quote}"`)
    .join("\n\n");
  const documentList = presentation.documents
    .map((doc) => {
      const item = itemLabel(doc.item);
      return `- ${doc.document} (from ${doc.provider}${item ? `; item ${item}` : ""})`;
    })
    .join("\n");
  const mailto = `mailto:?subject=${encodeURIComponent("Documents we need for your loan")}&body=${encodeURIComponent(documentList)}`;

  return <article className="cv-gp" aria-label="Answer">
    <p className="cv-gp-header">{presentation.header}</p>

    {sections.length > 2 && <nav className="cv-gp-links" aria-label="Jump to section">
      {sections.map(([id, label]) => <a key={id} href={`#${anchor}-${id}`}>{label}</a>)}
    </nav>}

    <section className="cv-gp-plan" aria-labelledby={`${anchor}-plan`}>
      <div className="cv-gp-plan__top">
        <h3 className="cv-gp-plan__title" id={`${anchor}-plan`}><span className="cv-gp-dot" aria-hidden="true" />Guidance</h3>
        <span className={`cv-gp-status cv-gp-status--${presentation.status}`}>
          {presentation.status === "very_workable" && <CheckIcon />}{STATUS_LABELS[presentation.status]}
        </span>
      </div>
      <p className="cv-gp-plan__headline">{presentation.headline}</p>
      <p className="cv-gp-plan__lead">Here&apos;s how it plays out:</p>
      <ol className="cv-gp-plan__lines">
        {presentation.plan.map((line, index) => <li key={`${line.lead}-${index}`}>
          <span className="cv-gp-num" aria-hidden="true">{index + 1}</span>
          <span><strong>{line.lead.replace(/:\s*$/, "")}:</strong> {line.text}</span>
        </li>)}
      </ol>
    </section>

    <section className="cv-gp-section" aria-labelledby={`${anchor}-items`}>
      <SectionLabel id={`${anchor}-items`} tone="items">Item details</SectionLabel>
      {items.map((item, index) => <div className="cv-gp-card" key={`${item.name}-${index}`} data-cv-item={index + 1}>
        <div className="cv-gp-card__top">
          <h4 className="cv-gp-card__title">{index + 1} · {item.name}</h4>
          <span className={`cv-gp-badge cv-gp-badge--${item.badge}`}>{BADGE_LABELS[item.badge]}</span>
        </div>
        <dl className="cv-gp-rows">
          <Row label="Rule">{item.rule}</Row>
          <Row label={scenario ? "This file" : "Applies when"}>{item.this_file}</Row>
          <Row label="What to do">{item.easy_fix}</Row>
          <Row label="Exception" tone="exception">{item.exception}</Row>
          <Row label="Tip">{item.tip}</Row>
          <Row label="Underwriter practice" tone="practice">{item.underwriter_practice}</Row>
          <Row label="Lender discretion" tone="discretion">{item.lender_discretion}</Row>
        </dl>
        <Citations source_ids={item.source_ids} byIndex={byIndex} selectedSource={selectedSource} onSelect={openSource} />
      </div>)}
    </section>

    {presentation.next_steps.length > 0 && <section className="cv-gp-box" aria-labelledby={`${anchor}-steps`}>
      <SectionLabel id={`${anchor}-steps`} tone="steps">Next steps · in order</SectionLabel>
      <ol className="cv-gp-steps">
        {presentation.next_steps.map((step, index) => {
          const id = `step-${index}`;
          const inputId = `${anchor}-${id}`;
          return <li key={id} className={completed.has(id) ? "is-done" : undefined}>
            <input id={inputId} type="checkbox" checked={completed.has(id)} onChange={() => toggleStep(id)} />
            <label htmlFor={inputId}>{step.text}</label>
          </li>;
        })}
      </ol>
    </section>}

    {presentation.talking_points.length > 0 && <section className="cv-gp-talk" aria-labelledby={`${anchor}-talk`}>
      <SectionLabel id={`${anchor}-talk`} tone="talk">Borrower talking points</SectionLabel>
      {presentation.talking_points.map((point, index) => <div className="cv-gp-talk__block" key={`${point.item}-${index}`}>
        <h4 className="cv-gp-talk__head">{point.heading}</h4>
        <blockquote>&ldquo;{point.quote}&rdquo;</blockquote>
      </div>)}
      <button className="cv-gp-btn cv-gp-btn--primary" type="button" onClick={() => void copyText(script, "script")}>
        {copied === "script" ? "Copied" : "Copy script"}
      </button>
    </section>}

    {presentation.documents.length > 0 && <section className="cv-gp-box" aria-labelledby={`${anchor}-docs`}>
      <SectionLabel id={`${anchor}-docs`} tone="docs">Documents checklist</SectionLabel>
      <div className="cv-gp-table-wrap">
        <table className="cv-gp-table">
          <thead><tr><th scope="col">Document</th><th scope="col">From</th><th scope="col">Item</th></tr></thead>
          <tbody>
            {presentation.documents.map((doc, index) => {
              const item = doc.item ? items[doc.item - 1] : undefined;
              return <tr key={`${doc.document}-${index}`}>
                <td>{doc.document}{doc.detail && <span className="cv-gp-table__detail">{doc.detail}</span>}</td>
                <td>{doc.provider}</td>
                <td>{item ? <span className={`cv-gp-badge cv-gp-badge--small cv-gp-badge--${item.badge}`}>{itemLabel(doc.item)}</span> : <span className="cv-gp-muted">File</span>}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="cv-gp-actions">
        <button className="cv-gp-btn cv-gp-btn--primary" type="button" onClick={() => void copyText(documentList, "documents")}>
          {copied === "documents" ? "Copied" : "Copy list"}
        </button>
        <a className="cv-gp-btn cv-gp-btn--secondary" href={mailto}>Email list to buyer</a>
      </div>
    </section>}

    {presentation.confirm_first && <div className="cv-gp-confirm" id={`${anchor}-confirm`}>
      <span className="cv-gp-badge cv-gp-badge--confirm">Confirm first</span>
      <span>{presentation.confirm_first}</span>
    </div>}

    {presentation.footer && <footer className="cv-gp-footer">{presentation.footer}</footer>}
  </article>;
}
