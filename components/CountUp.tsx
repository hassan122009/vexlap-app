"use client";

import { useCountUp } from "@/lib/use-count-up";

/**
 * A figure that counts up once when it first appears. Used only for a number a
 * person reads on arrival, never for one that changes while they watch it.
 */
export default function CountUp({ value, className = "" }: { value: number; className?: string }) {
  const shown = useCountUp(value);
  return <span className={className}>{shown}</span>;
}
