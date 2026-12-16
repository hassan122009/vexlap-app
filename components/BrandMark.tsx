/**
 * Hassan's logo, given room. The character is detailed, so it sits inside a
 * white rounded tile the way an app icon holds a mark. The smallest sizes use
 * a head-and-hat crop so the shape still reads instead of turning to mush.
 */
export default function BrandMark({
  size = 36,
  variant = "head",
  className = "",
}: {
  size?: number;
  variant?: "head" | "full";
  className?: string;
}) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-black/[0.06] ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${base}/logo-${variant === "full" ? "full" : "head"}.png`}
        alt="فيكس لاب"
        style={{ width: "88%", height: "88%", objectFit: "contain" }}
      />
    </span>
  );
}
