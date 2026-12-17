/**
 * Hassan's logo, given room. The whole character sits inside a white rounded
 * tile the way an app icon holds a mark, with a margin on all four sides so
 * nothing is ever cut by the tile edge. At header sizes the figure is small
 * but it reads as a person holding a card, which a tighter crop did not.
 */
export default function BrandMark({
  size = 36,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  // Small, preloaded files: the full-size artwork is a megabyte, and at header
  // size it left the tile blank while it downloaded.
  const file = size >= 64 ? "/logo-256.png" : "/logo-128.png";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-black/[0.06] ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${base}${file}`}
        width={size}
        height={size}
        alt="فيكس لاب"
        style={{ width: "82%", height: "82%", objectFit: "contain" }}
      />
    </span>
  );
}
