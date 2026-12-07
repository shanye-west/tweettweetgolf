import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex rounded-xl bg-muted p-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-lg font-semibold transition-colors",
            size === "sm" ? "py-1.5 text-xs" : "py-2 text-sm",
            value === o.value
              ? "bg-[var(--brand-primary)] text-[var(--brand-cream)] shadow-sm"
              : "text-muted-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-baseline justify-between px-1">
      <h2 className="font-display text-sm font-bold tracking-[0.12em] text-[var(--brand-secondary)]">
        {children}
      </h2>
      {aside}
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm", className)}>
      {children}
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <Panel className="px-6 py-10 text-center">
      {icon && (
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          {icon}
        </div>
      )}
      <div className="font-semibold text-foreground">{title}</div>
      {children && <div className="mt-1 text-sm text-muted-foreground">{children}</div>}
    </Panel>
  );
}

export function PageLoading() {
  return (
    <div className="space-y-3 px-4 py-6" aria-busy="true">
      <div className="h-28 animate-pulse rounded-2xl bg-muted" />
      <div className="h-10 animate-pulse rounded-xl bg-muted" />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/70" />
      ))}
    </div>
  );
}
