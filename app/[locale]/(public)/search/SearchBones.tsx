// The shapes of /search while it has no answer yet: the filters, the list and
// the preview, drawn in the page's own boxes (search.css) with a bone standing
// in each line of text. The boxes keep their real padding and line heights, so
// the results land where the bones stood. No words and no hooks: the route's
// loading.tsx uses them as well as the client.

import type { CSSProperties } from "react";

/** One line of text, as wide as given. Its height follows the text it stands in. */
export function Bone({ w, className = "" }: { w: string; className?: string }) {
  return <i className={`sr-bone skeleton ${className}`} style={{ width: w }} />;
}

const times = <T,>(n: number, render: (i: number) => T) => Array.from({ length: n }, (_, i) => render(i));

function RowBones({ index }: { index: number }) {
  return (
    <div className="sr-row" style={{ "--sr-i": index } as CSSProperties}>
      <span className="sr-cov skeleton" />
      <div className="sr-row-body">
        <p className="sr-meta"><Bone w="150px" /></p>
        <p className="sr-title"><Bone w={["72%", "58%", "66%", "48%", "70%"][index % 5]} /></p>
        <p className="sr-by"><Bone w="34%" /></p>
        <p className="sr-excerpt"><Bone w="97%" /><br /><Bone w={["82%", "64%", "74%"][index % 3]} /></p>
        <div className="sr-foot">
          <p className="sr-evidence"><Bone w="62%" /></p>
          <div className="sr-acts">
            <Bone w="92px" className="sr-bone--button" />
            <span className="sr-icon"><Bone w="20px" className="sr-bone--icon" /></span>
            <span className="sr-icon"><Bone w="20px" className="sr-bone--icon" /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FacetBones() {
  return (
    <div className="sr-facets">
      <div className="sr-facets-head"><Bone w="64px" /></div>
      {[3, 4, 2].map((rows, g) => (
        <div key={g} className="sr-group">
          <p className="sr-group-bone"><Bone w={["104px", "72px", "80px"][g]} /></p>
          {times(rows, (i) => (
            <p key={i} className="sr-opt">
              <Bone w="18px" className="sr-bone--box" />
              <span><Bone w={["84%", "62%", "74%", "52%"][i]} /></span>
              <Bone w="20px" />
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PreviewBones() {
  return (
    <div className="sr-pv">
      <div className="sr-pv-top">
        <span className="sr-cov skeleton" />
        <div>
          <p className="sr-meta"><Bone w="80%" /></p>
          <p className="sr-pv-title"><Bone w="96%" /><br /><Bone w="70%" /></p>
          <p className="sr-meta"><Bone w="60%" /></p>
        </div>
      </div>
      <div className="sr-pv-acts">
        <Bone w="100%" className="sr-bone--button" />
        <div>{times(3, (i) => <Bone key={i} w="100%" className="sr-bone--button" />)}</div>
      </div>
      <div className="sr-facts">
        {[60, 40, 48].map((w) => (
          <div key={w}><span><Bone w="72px" /></span><span><Bone w={`${w}%`} /></span></div>
        ))}
      </div>
    </div>
  );
}

export function ListBones() {
  return <div className="sr-list">{times(6, (i) => <RowBones key={i} index={i} />)}</div>;
}

export function RelatedBones() {
  return <p className="sr-related">{[112, 96, 74, 88].map((w) => <span key={w}><Bone w={`${w}px`} /></span>)}</p>;
}

/** The phone's Filter and Sort buttons; search.css hides the bar from lg. */
export function BarBones() {
  return (
    <div className="sr-bar under-topbar">
      <Bone w="50%" className="sr-bone--button" />
      <Bone w="50%" className="sr-bone--button" />
    </div>
  );
}
