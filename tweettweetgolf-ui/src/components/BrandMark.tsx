/**
 * Placeholder brand: a golf ball that's also a bird (a "birdie"), on an ink
 * tile. Same artwork as public/images/logo-mark.svg (favicon / splash).
 */
export function BrandMark({ className }: { className?: string }) {
  return <img src="/images/logo-mark.svg" alt="" className={className} draggable={false} />;
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={"font-display font-extrabold lowercase leading-none tracking-tight " + (className ?? "")}>
      tweet tweet golf
    </span>
  );
}
