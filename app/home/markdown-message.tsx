"use client";

import { useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import type { CitationSource } from "../../lib/api";
import { MessageLink } from "../_components/message-link";
import { citationLabel, distinctSources, sourcesBySection } from "./citation-label";
import { SOURCE_KIND_LABELS, sourceKind } from "./source-kind";
import styles from "./workspace.module.css";

type MarkdownMessageProps = {
  content: string;
  sources: CitationSource[];
  // A general policy question's short answer: shown in the Game Plan's yellow card, no headings.
  shortAnswer?: boolean;
  onCitationSelect?: (
    source: CitationSource,
    visibleSources: CitationSource[],
  ) => void;
};

// One run of adjacent markers, "[11][12]" or "[3] [7]", but not a Markdown link "[1](...)".
const MARKER_RUN = /(?:[ \t]*\[\d+\](?![ \t]*\())+/g;

/** "[11][12]" becomes one citation link per distinct section, separated by spaces. */
function withCitationLinks(markdown: string, byIndex: Map<number, CitationSource>) {
  return markdown.replace(MARKER_RUN, (run) => {
    const seen = new Set<number>();
    const links = Array.from(run.matchAll(/\[(\d+)\]/g), (match) => Number(match[1]))
      .filter((index) => {
        const section = byIndex.get(index)?.index ?? index;
        if (seen.has(section)) return false;
        seen.add(section);
        return true;
      })
      .map((index) => `[${index}](#citation-${index})`);
    return `${run.match(/^[ \t]*/)?.[0] ?? ""}${links.join(" ")}`;
  });
}

/** The chip text: the section code ("II.D.3.g"), or the source kind when it is not the handbook. */
function chipLabel(source: CitationSource) {
  const kind = sourceKind(source);
  if (kind !== "guideline") return SOURCE_KIND_LABELS[kind];
  return citationLabel(source).split(/\s*:\s*/)[0] || citationLabel(source);
}

function citedIndexes(markdown: string) {
  return new Set(Array.from(markdown.matchAll(/\[(\d+)\](?!\s*\()/g), (match) => Number(match[1])));
}

export function MarkdownMessage({ content, sources, shortAnswer = false, onCitationSelect }: MarkdownMessageProps) {
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const sourceList = useRef<HTMLDivElement>(null);
  const cited = citedIndexes(content);
  // [2] and [3] from the same section resolve to one listed source.
  const byIndex = sourcesBySection(sources.filter((source) => cited.has(source.index)));
  const citedSources = distinctSources(byIndex.keys(), byIndex);

  function citation(index: number) {
    const source = byIndex.get(index);
    if (!source) return;
    setHighlighted(source.index);
    sourceList.current?.querySelector(`[data-source-index="${source.index}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    onCitationSelect?.(source, citedSources);
  }

  const markdown = (
    <div className={`${styles.markdown}${shortAnswer ? " cv-short__body" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children }: { href?: string; children?: ReactNode }) {
            const match = href?.match(/^#citation-(\d+)$/);
            if (match) {
              const index = Number(match[1]);
              const source = byIndex.get(index);
              return <button type="button" className={styles.citationButton} disabled={!source} onClick={() => citation(index)} aria-label={`Show source ${index}`} title={source ? citationLabel(source) : undefined}>{source ? chipLabel(source) : children}</button>;
            }
            return <MessageLink href={href}>{children}</MessageLink>;
          },
        }}
      >
        {withCitationLinks(content, byIndex)}
      </ReactMarkdown>
    </div>
  );

  return (
    <>
      {shortAnswer ? <div className="cv-gp cv-short"><section className="cv-gp-plan" aria-label="Answer">{markdown}</section></div> : markdown}
      {citedSources.length > 0 && (
        <div className={styles.sourceList} aria-label="Sources" ref={sourceList}>
          {citedSources.map((source) => (
            <button
              type="button"
              data-source-index={source.index}
              data-source-kind={sourceKind(source)}
              key={`${source.index}-${source.document_id}-${source.page_number}`}
              className={highlighted === source.index ? styles.highlightedSource : undefined}
              aria-pressed={highlighted === source.index}
              onClick={() => citation(source.index)}
            >
              {sourceKind(source) !== "guideline" && <small>{SOURCE_KIND_LABELS[sourceKind(source)]}</small>}
              <strong>{citationLabel(source)}</strong>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
