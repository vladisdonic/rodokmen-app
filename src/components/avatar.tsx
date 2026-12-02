import type { LifeStatus } from "@/lib/people";
import { mediaUrl } from "@/lib/media";

/**
 * Kruh s fotkou alebo monogramom (Instrument Serif). Žijúci plný, zosnulý prstenec,
 * chýbajúce údaje prerušovaný prstenec – rovnako ako hviezdy v súhvezdí.
 */
export function Avatar({
  initials,
  portraitId,
  status = "alive",
  size = 40,
  highlight = false,
}: {
  initials: string;
  portraitId?: string | null;
  status?: LifeStatus;
  size?: number;
  highlight?: boolean;
}) {
  const ring = highlight
    ? "bg-accent text-night"
    : status === "alive"
      ? "bg-ink text-night"
      : status === "unknown"
        ? "border-[1.5px] border-dashed border-ink-3 text-ink-2"
        : "border-[1.5px] border-ink-3 text-ink-2";

  return (
    <span
      className={`relative flex flex-none items-center justify-center overflow-hidden rounded-full font-serif ${ring}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {portraitId ? (
        // eslint-disable-next-line @next/next/no-img-element -- súkromné náhľady idú cez vlastnú route, nie next/image
        <img src={mediaUrl(portraitId, "thumb")} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}
