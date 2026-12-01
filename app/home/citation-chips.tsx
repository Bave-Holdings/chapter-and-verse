"use client";

import { citationLabel, distinctSources } from "./citation-label";
import { SOURCE_KIND_LABELS, sourceKind } from "./source-kind";

import type { CitationSource, SourceIds, SourceKind } from "../../lib/api";

/** Citation chips shared by every answer layout: guideline first, labeled non-guideline kinds. */

// Guideline citations first and lender overlays last, as before the source kinds.
const KIND_ORDER: Record<SourceKind, number> = {
  guideline: 0,
  comparison: 1,
  calculation: 2,
  practice: 3,
  overlay: 4,
};

export function uniqueSourceIds(ids: number[]) {
  return [...new Set(ids.filter(Number.isInteger))];
}

export function collectSourceIds(value: unknown, output: number[] = []): number[] {
  if (Array.isArray(value)) {
    value.forEach((item) => collectSourceIds(item, output));
  } else if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.source_ids)) {
      output.push(...record.source_ids.filter((id): id is number => Number.isInteger(id)));
    }
    Object.values(record).forEach((item) => collectSourceIds(item, output));
  }
  return uniqueSourceIds(output);
}

export function fullSourceLabel(source: CitationSource) {
  const kind = sourceKind(source);
  const parts = [
    kind === "guideline" ? null : SOURCE_KIND_LABELS[kind],
    source.sub_section_id || source.section_id || source.title,
    source.doc_name,
    source.page_number ? `p. ${source.page_number}` : null,
  ].filter((part, index, values): part is string => Boolean(part) && values.indexOf(part) === index);
  return parts.join(" · ") || "Source";
}

export type CitationProps = SourceIds & {
  byIndex: Map<number, CitationSource>;
  selectedSource: number | null;
  onSelect: (source: CitationSource) => void;
  inline?: boolean;
};

export function Citations({ source_ids, byIndex, selectedSource, onSelect, inline = false }: CitationProps) {
  const matched = distinctSources(uniqueSourceIds(source_ids), byIndex)
    .sort((a, b) => KIND_ORDER[sourceKind(a)] - KIND_ORDER[sourceKind(b)] || a.index - b.index);

  if (!matched.length) return null;
  const Wrapper = inline ? "span" : "div";
  return <Wrapper className={`cv-cites${inline ? " cv-cites--inline" : ""}`}>
    {matched.map((source) => {
      const kind = sourceKind(source);
      return <button
        key={source.index}
        type="button"
        className={`cv-cite cv-cite--${kind === "guideline" ? "source" : `${kind} cv-cite--labeled`}`}
        aria-pressed={selectedSource === source.index}
        title={fullSourceLabel(source)}
        onClick={() => onSelect(source)}
      >{kind !== "guideline" && <><span className="cv-cite__kind">{SOURCE_KIND_LABELS[kind]}</span><span className="cv-cite__sep">{" · "}</span></>}<span className="cv-cite__label">{citationLabel(source)}</span></button>;
    })}
  </Wrapper>;
}
