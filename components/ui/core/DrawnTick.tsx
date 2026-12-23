/** A tick that draws itself when it appears. The stylesheet draws it
 *  (`jr-tick` on the journal pages, `adm-tick` in the admin panel); without
 *  motion it is simply there. */
export default function DrawnTick({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
