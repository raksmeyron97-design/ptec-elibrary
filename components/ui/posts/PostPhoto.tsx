import Image from "next/image";

/**
 * A post's cover in a 3:2 frame. A post without one gets a quiet plate with
 * the college seal, not a block of colour with its own title printed again.
 */
export default function PostPhoto({
  src,
  alt = "",
  sizes,
  priority = false,
  className = "",
  settle = false,
}: {
  src: string | null;
  alt?: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** Ease back to size on first paint (the page's lead photo). */
  settle?: boolean;
}) {
  return (
    <div className={`relative aspect-[3/2] overflow-hidden rounded-lg bg-divider ${className}`}>
      {src ? (
        <Image
          src={src}
          alt={alt}
          fill
          priority={priority}
          sizes={sizes}
          data-settle
          className={`post-zoom object-cover ${settle ? "post-settle" : ""}`}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-brand/[0.08]">
          <Image src="/logo.png" alt="" width={96} height={96} className="h-[38%] w-auto opacity-25" />
        </div>
      )}
    </div>
  );
}
