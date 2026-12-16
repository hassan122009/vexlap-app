/**
 * The mark, drawn rather than scaled down: the full logo is a 1150x1280
 * illustration, and squeezing it to 32px made mush.
 */
export default function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="فيكس لاب"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="9" fill="#1c2840" />
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="none" stroke="#2f5bf5" strokeOpacity="0.55" />
      <path d="M9 10.5 16 22l7-11.5" fill="none" stroke="#8fb0ff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="23.5" r="1.6" fill="#2fbf87" />
    </svg>
  );
}
