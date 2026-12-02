"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { containRect, type Box, type Rect } from "@/lib/photo-tags";

/**
 * Kde leží viditeľný obrázok (`object-fit: contain`) voči jeho rodičovi s `position: relative`.
 * Vrstva s rámčekmi sa podľa toho natiahne presne na fotku, aj keď okolo nej sú pruhy.
 */
export function useImageRect() {
  const imgRef = useRef<HTMLImageElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);

  const measure = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const inner = containRect(
      { width: img.clientWidth, height: img.clientHeight },
      { width: img.naturalWidth, height: img.naturalHeight },
    );
    setRect(inner && { ...inner, left: inner.left + img.offsetLeft, top: inner.top + img.offsetTop });
  }, []);

  // Obrázok z cache môže byť načítaný skôr, než React pripojí onLoad (pri hydratácii), a prvé meranie
  // ResizeObservera môže prísť ešte bez prirodzených rozmerov – preto zmerať aj hneď, ak je hotový.
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) measure();
    const observer = new ResizeObserver(measure);
    observer.observe(img);
    return () => observer.disconnect();
  }, [measure]);

  return { imgRef, rect, measure };
}

export const boxStyle = (box: Box) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});
