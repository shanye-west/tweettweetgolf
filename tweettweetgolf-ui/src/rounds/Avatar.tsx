import { cn } from "../lib/utils";

const TONES = [
  "bg-emerald-100 text-emerald-900",
  "bg-amber-100 text-amber-900",
  "bg-sky-100 text-sky-900",
  "bg-rose-100 text-rose-900",
  "bg-violet-100 text-violet-900",
  "bg-lime-100 text-lime-900",
];

const SIZES = { sm: "h-9 w-9 text-xs", md: "h-11 w-11 text-sm", lg: "h-20 w-20 text-2xl" };

/** Initials on a colour picked from the player id, so it's stable everywhere. */
export function Avatar({ id, name, size = "sm", className }: { id: string; name: string; size?: keyof typeof SIZES; className?: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const tone = TONES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TONES.length];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full font-display font-extrabold", SIZES[size], tone, className)}>
      {initials || "?"}
    </span>
  );
}
