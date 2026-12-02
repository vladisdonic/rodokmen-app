"use client";

import { useEffect, useRef } from "react";

/**
 * Kým je prekrytie otvorené, stránka pod ním sa neposúva. `media` obmedzí zámok na šírky, kde prekrýva celú obrazovku;
 * pri otočení či zmene šírky sa zámok zapne alebo uvoľní. Body sa pripne cez position: fixed – samotné overflow: hidden
 * staršie iOS Safari pri posúvaní prstom ignoruje. Pozícia stránky sa po uvoľnení vráti.
 */
export function useScrollLock(active = true, media = "all") {
  useEffect(() => {
    if (!active) return;
    const query = window.matchMedia(media);
    const body = document.body;
    let lockedAt: number | null = null;

    const lock = () => {
      if (lockedAt !== null) return;
      lockedAt = window.scrollY;
      Object.assign(body.style, { position: "fixed", top: `-${lockedAt}px`, left: "0", right: "0" });
    };
    const release = () => {
      if (lockedAt === null) return;
      const y = lockedAt;
      lockedAt = null;
      Object.assign(body.style, { position: "", top: "", left: "", right: "" });
      window.scrollTo(0, y);
    };
    const update = () => (query.matches ? lock() : release());

    update();
    query.addEventListener("change", update);
    return () => {
      query.removeEventListener("change", update);
      release();
    };
  }, [active, media]);
}

const MIN_DISTANCE = 50;

/** Vodorovné potiahnutie jedným prstom: doľava ďalšia, doprava predchádzajúca. Zvislé posúvanie a priblíženie dvoma prstami ignoruje. */
export function useSwipe(onPrevious?: () => void, onNext?: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart(event: React.TouchEvent) {
      const touch = event.touches[0];
      start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd(event: React.TouchEvent) {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) onNext?.();
      else onPrevious?.();
    },
  };
}
