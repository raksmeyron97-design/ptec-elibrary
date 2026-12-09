// components/about/actions.tsx
//
// The action treatments the About pages share: internal links, external/`tel:`
// links, in-page anchors, and the official-contact details.
//
// Two rules these enforce:
//
//   1. NO DEAD CONTROLS. Every component here requires a real destination.
//      A missing href renders nothing at all rather than a disabled-looking
//      button — an unusable control is worse than an absent one.
//   2. Locale-aware vs plain links are NOT interchangeable. `AboutLinkAction`
//      takes an internal, locale-agnostic path and routes it through
//      @/i18n/navigation so it picks up /km. `AboutExternalAction` takes an
//      absolute URL, `tel:` or `mailto:` and uses a plain <a> — running one of
//      those through the localized Link would produce "/km/tel:012...".
//
// Visual rules: one filled `primary` per view; everything else is an outlined
// `secondary` or a `link` (brand text, an arrow). 8px radius; 48px tall on a
// phone and 44px from `lg`, so every target clears the 44px floor.

import type { ReactNode } from "react";
import { ArrowRight, ExternalLink, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { FactList, type Fact } from "./primitives";

type Variant = "primary" | "secondary" | "link" | "onDark";

const VARIANTS: Record<Variant, string> = {
  primary:
    "min-h-12 rounded-lg bg-brand px-[18px] text-brand-contrast hover:bg-brand-hover lg:min-h-11",
  secondary:
    "min-h-12 rounded-lg border border-border-strong bg-bg-surface px-[18px] text-text-heading hover:border-brand hover:text-brand lg:min-h-11",
  // A text link: no box, but the hit area still clears 44px.
  link: "min-h-11 rounded text-brand hover:underline hover:underline-offset-4",
  onDark:
    "min-h-12 rounded-lg border border-white/35 px-[18px] text-white hover:bg-white/10 [--focus-color:#fff] lg:min-h-11",
};

const BASE =
  "about-wrap inline-flex items-center justify-center gap-2 text-[14px] font-semibold transition-colors";

function Content({
  icon: Icon,
  trailingIcon: Trailing,
  children,
}: {
  icon?: LucideIcon;
  trailingIcon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <>
      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {children}
      {Trailing && <Trailing className="h-4 w-4 shrink-0" aria-hidden="true" />}
    </>
  );
}

type CommonProps = {
  icon?: LucideIcon;
  /** An icon after the label — the arrow of a "Borrowing rules →" link. */
  trailingIcon?: LucideIcon;
  children: ReactNode;
  variant?: Variant;
  className?: string;
};

/** An internal link. `href` is locale-agnostic ("/theses"), never "/km/...". */
export function AboutLinkAction({
  href,
  variant = "secondary",
  className = "",
  ...content
}: CommonProps & { href: string | null | undefined }) {
  if (!href) return null;
  return (
    <Link href={href} className={`${BASE} ${VARIANTS[variant]} ${className}`}>
      <Content {...content} />
    </Link>
  );
}

/** A text link with a trailing arrow — the "Browse the e-Library →" shape. */
export function AboutArrowLink({
  href,
  children,
  className = "",
}: {
  href: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AboutLinkAction href={href} variant="link" trailingIcon={ArrowRight} className={className}>
      {children}
    </AboutLinkAction>
  );
}

/**
 * An IN-PAGE anchor ("#directory"). Neither of the other two: routing a
 * fragment through the localized Link would produce "/km#directory" as a
 * navigation, and AboutExternalAction's contract is an absolute URL.
 */
export function AboutAnchorAction({
  targetId,
  variant = "secondary",
  className = "",
  ...content
}: CommonProps & { targetId: string }) {
  return (
    <a href={`#${targetId}`} className={`${BASE} ${VARIANTS[variant]} ${className}`}>
      <Content {...content} />
    </a>
  );
}

/**
 * An absolute URL, `tel:` or `mailto:` link.
 *
 * `newTab` adds the security rel AND a visually-hidden "opens in a new tab"
 * note, because a link that silently steals the tab is a WCAG 3.2.5 failure.
 */
export function AboutExternalAction({
  href,
  variant = "secondary",
  newTab = false,
  newTabLabel,
  className = "",
  icon,
  trailingIcon,
  children,
}: CommonProps & {
  href: string | null | undefined;
  newTab?: boolean;
  newTabLabel?: string;
}) {
  if (!href || !href.trim()) return null;
  return (
    <a
      href={href}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
    >
      <Content icon={icon} trailingIcon={trailingIcon}>
        {children}
      </Content>
      {newTab && (
        <>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
          {newTabLabel && <span className="sr-only">{newTabLabel}</span>}
        </>
      )}
    </a>
  );
}

/** A row of actions: stacked full width on a phone, inline from `sm`. */
export function ActionRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-about-print="hide"
      className={`flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-3 [&>*]:w-full sm:[&>*]:w-auto ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * The library's OFFICIAL contact channels — desk phone, institutional email,
 * address, hours — as label/value rows.
 *
 * This exists so the Team and Committee pages can offer a way to reach staff
 * WITHOUT publishing anyone's personal phone number or Gmail address. Every
 * value comes from published system settings, i.e. a channel the institution
 * has chosen to make public. The page wraps it in its own section.
 */
export function OfficialContactDetails({
  deskLabel,
  desk,
  deskHref,
  emailLabel,
  email,
  addressLabel,
  address,
  hoursLabel,
  hours,
  actions,
  privacyNote,
}: {
  deskLabel: string;
  desk?: string | null;
  deskHref?: string | null;
  emailLabel: string;
  email?: string | null;
  addressLabel?: string;
  address?: string | null;
  hoursLabel: string;
  hours?: string | null;
  actions?: ReactNode;
  privacyNote?: string;
}) {
  const link = "rounded font-medium text-brand hover:underline";
  const facts: Fact[] = [];
  if (desk) {
    facts.push({
      key: "desk",
      label: deskLabel,
      value: deskHref ? (
        <a href={deskHref} className={link}>
          {desk}
        </a>
      ) : (
        desk
      ),
    });
  }
  // An email is only linkable when it is actually an address. The source form
  // supplied "Info.ptec.edu.kh", which has no "@" — a mailto: built from it
  // would fail silently in the reader's mail client.
  if (email) {
    facts.push({
      key: "email",
      label: emailLabel,
      value: email.includes("@") ? (
        <a href={`mailto:${email}`} className={link}>
          {email}
        </a>
      ) : (
        email
      ),
    });
  }
  if (address && addressLabel) facts.push({ key: "address", label: addressLabel, value: address });
  if (hours) facts.push({ key: "hours", label: hoursLabel, value: hours });

  return (
    <div>
      <FactList facts={facts} />
      {actions && <ActionRow className="mt-6">{actions}</ActionRow>}
      {privacyNote && (
        <p className="about-copy about-measure mt-5 text-[13px] text-text-muted">{privacyNote}</p>
      )}
    </div>
  );
}
