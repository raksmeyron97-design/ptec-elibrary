import Link from "next/link";

export type Figure = {
  key: string;
  label: string;
  value: string;
  note?: string | null;
  /** The list behind the number. */
  href?: string;
};

/** The row of numbers directly under a page's band. */
export default function Figures({ figures }: { figures: Figure[] }) {
  return (
    <dl className="ct-figures" data-count={figures.length}>
      {figures.map((figure) => (
        <div key={figure.key}>
          <dt>{figure.href ? <Link href={figure.href} scroll={false}>{figure.label}</Link> : figure.label}</dt>
          <dd>{figure.value}</dd>
          {figure.note && <dd className="adm-meta">{figure.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
