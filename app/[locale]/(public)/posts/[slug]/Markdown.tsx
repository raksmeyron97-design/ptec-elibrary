// app/[locale]/(public)/posts/[slug]/Markdown.tsx
// ──────────────────────────────────────────────────────────────────
// Renders a post body. The grammar lives in `lib/markdown/parse.ts` (pure,
// unit-tested); this file owns only how each node looks.
//
// Everything is React elements — no `dangerouslySetInnerHTML`, no sanitiser
// in the path — so an author cannot inject markup through a post body, and
// the two URL-bearing nodes (links, images) are scheme-checked by
// `isSafeHref()` before they are rendered at all.
//
// Rhythm, measure, images, figures and tables are styled by `.prose-content`
// in globals.css; the classes here add colour and the accent details. Both
// the public post page and the admin preview modal wrap this in
// `.prose-content`, so anything typographic belongs there, not here.
// ──────────────────────────────────────────────────────────────────

import React from "react";
import {
  blockText,
  isExternalHref,
  parseDocument,
  type BlockNode,
  type InlineNode,
} from "@/lib/markdown/parse";

export { extractToc, computeReadingTime } from "@/lib/markdown/parse";
export type { TocEntry } from "@/lib/markdown/parse";

/**
 * A body image from the post's Markdown.
 *
 * Deliberately a plain <img>, not next/image: the URL comes from whatever an
 * editor pasted into the body, and next/image throws at request time for any
 * host missing from `images.remotePatterns` in next.config.ts — which would
 * take the whole article down over one image. Sizing and rounding come from
 * `.prose-content :where(img)` in globals.css.
 */
function InlineImage({ src, alt }: { src: string; alt: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={src} alt={alt} loading="lazy" decoding="async" />
  );
}

// ── Inline nodes ──────────────────────────────────────────────────

function renderInline(nodes: InlineNode[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case "text":
        return <React.Fragment key={key}>{node.value}</React.Fragment>;

      case "break":
        return <br key={key} />;

      case "code":
        return (
          <code
            key={key}
            className="rounded-md border border-brand/10 bg-brand/5 px-1.5 py-0.5 font-mono text-[0.85em] text-brand"
          >
            {node.value}
          </code>
        );

      case "strong":
        return (
          <strong key={key} className="font-semibold text-text-heading">
            {renderInline(node.children, key)}
          </strong>
        );

      case "em":
        return <em key={key}>{renderInline(node.children, key)}</em>;

      case "del":
        return (
          <s key={key} className="text-text-muted decoration-text-muted/60">
            {renderInline(node.children, key)}
          </s>
        );

      case "link": {
        // Only links that leave the site open in a new tab. An in-page
        // anchor or an internal path opening a tab is a bug readers feel:
        // the table of contents and "see the rules" links both land here.
        const external = isExternalHref(node.href);
        return (
          <a
            key={key}
            href={node.href}
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className="font-semibold text-brand underline decoration-brand/40 underline-offset-[3px] transition-colors hover:decoration-brand"
          >
            {renderInline(node.children, key)}
          </a>
        );
      }

      case "image":
        return <InlineImage key={key} src={node.src} alt={node.alt} />;
    }
  });
}

// ── Block nodes ───────────────────────────────────────────────────

const HEADING_CLASS: Record<number, string> = {
  1: "mt-10 mb-4 font-record text-[30px] font-bold text-brand",
  2: "mt-9 mb-4 font-record text-[26px] font-bold text-brand scroll-mt-24",
  3: "mt-7 mb-2.5 font-record text-[21px] font-bold text-brand scroll-mt-24",
  4: "mt-6 mb-2 font-semibold text-text-heading",
  5: "mt-5 mb-2 font-semibold text-text-heading",
  6: "mt-5 mb-2 font-semibold text-text-muted",
};

/** A quote up to this long is a theme or a motto and is set large; a longer
 *  one stays at reading size. */
const MOTTO_LENGTH = 180;

function renderBlocks(blocks: BlockNode[], keyPrefix: string, depth = 0): React.ReactNode[] {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-${idx}`;

    switch (block.type) {
      case "heading": {
        const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
        return (
          <Tag key={key} id={block.id ?? undefined} className={HEADING_CLASS[block.level]}>
            {renderInline(block.children, key)}
          </Tag>
        );
      }

      case "paragraph":
        return (
          <p key={key} className="text-text-body">
            {renderInline(block.children, key)}
          </p>
        );

      case "codeBlock":
        return (
          <div key={key} className="my-5 overflow-hidden rounded-xl border border-brand/20 shadow-sm">
            {block.lang && (
              <div className="border-b border-white/10 bg-plate px-5 py-2 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
                {block.lang}
              </div>
            )}
            <pre className="overflow-x-auto bg-plate p-5 text-sm leading-relaxed text-slate-100">
              <code className={`font-mono${block.lang ? ` language-${block.lang}` : ""}`}>
                {block.value}
              </code>
            </pre>
          </div>
        );

      case "blockquote":
        return (
          <blockquote
            key={key}
            data-rise
            className={`mb-10 mt-9 [&>:last-child]:mb-0 ${
              blockText(block.children).length <= MOTTO_LENGTH
                ? "font-record text-[clamp(22px,2.3vw,31px)] font-bold leading-[1.4] [&:lang(km)]:leading-[1.65] [&_*]:text-brand"
                : "[&>p]:text-text-heading"
            }`}
          >
            <span data-line aria-hidden="true" className="mb-4 block h-[3px] w-16 origin-left bg-accent" />
            {renderBlocks(block.children, key, depth + 1)}
          </blockquote>
        );

      case "list": {
        const spacing = depth > 0 ? "mt-2 mb-0" : "my-4";
        const items = block.items.map((item, i) => {
          const itemKey = `${key}-i${i}`;
          // Only a loose item holds <p> children, and only its last one needs
          // the trailing paragraph margin taken back.
          const flush = block.tight ? "" : " [&>p:last-child]:mb-0";
          // A tight item's paragraphs render as bare inline runs: wrapping
          // them in <p> would add the 1.5em paragraph rhythm between one-line
          // bullets and the list would read as a stack of paragraphs.
          const body =
            block.tight
              ? item.children.flatMap((child, ci) =>
                  child.type === "paragraph"
                    ? renderInline(child.children, `${itemKey}-${ci}`)
                    : renderBlocks([child], `${itemKey}-${ci}`, depth + 1)
                )
              : renderBlocks(item.children, itemKey, depth + 1);

          // A task item replaces the marker with its checkbox.
          if (item.checked !== null) {
            return (
              <li key={itemKey} className={`flex items-start gap-2.5${flush}`}>
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly
                  disabled
                  aria-label={item.checked ? "Completed" : "Not completed"}
                  className="mt-[0.45em] h-3.5 w-3.5 shrink-0 accent-accent"
                />
                <span className={item.checked ? "text-text-muted line-through" : undefined}>{body}</span>
              </li>
            );
          }

          if (block.ordered) {
            return (
              <li key={itemKey} className={`pl-1${flush}`}>
                {body}
              </li>
            );
          }

          return (
            <li
              key={itemKey}
              className={`relative pl-5${flush} before:absolute before:left-0 before:top-[0.6em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-accent`}
            >
              {body}
            </li>
          );
        });

        return block.ordered ? (
          <ol
            key={key}
            start={block.start === 1 ? undefined : block.start}
            className={`${spacing} list-decimal space-y-2 pl-6 text-text-body marker:font-bold marker:text-brand`}
          >
            {items}
          </ol>
        ) : (
          <ul key={key} className={`${spacing} list-none space-y-2 pl-6 text-text-body`}>
            {items}
          </ul>
        );
      }

      case "table":
        // Borders, padding and the header fill come from `.prose-content`,
        // which also makes the table its own horizontal scroll container so a
        // wide one never widens the article column.
        return (
          <table key={key} className="my-6">
            <thead>
              <tr>
                {block.header.map((cell, ci) => (
                  <th key={`${key}-h${ci}`} style={block.align[ci] ? { textAlign: block.align[ci]! } : undefined}>
                    {renderInline(cell, `${key}-h${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={`${key}-r${ri}`}>
                  {row.map((cell, ci) => (
                    <td
                      key={`${key}-r${ri}c${ci}`}
                      style={block.align[ci] ? { textAlign: block.align[ci]! } : undefined}
                    >
                      {renderInline(cell, `${key}-r${ri}c${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );

      case "figure":
        return (
          <figure key={key}>
            <InlineImage src={block.src} alt={block.alt} />
            {block.alt.trim() !== "" && <figcaption>{block.alt}</figcaption>}
          </figure>
        );

      case "thematicBreak":
        return (
          <hr
            key={key}
            className="my-9 h-px border-0 bg-divider"
          />
        );
    }
  });
}

export default function Markdown({ content }: { content: string }) {
  if (!content?.trim()) return null;
  return <>{renderBlocks(parseDocument(content), "b")}</>;
}
