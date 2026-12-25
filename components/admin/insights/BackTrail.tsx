import Link from "next/link";

/** "Data Quality" above the title of a page under it. The top bar already says
 *  it on a wide screen, where the band hides this. */
export default function BackTrail({ href, label }: { href: string; label: string }) {
  return (
    <nav aria-label={label}>
      <Link href={href}>{label}</Link>
    </nav>
  );
}
