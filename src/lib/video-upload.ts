import { POSTER_SIDE, posterTime } from "./media-limits";
import { canvasJpeg } from "./resize-image";

function once(target: HTMLVideoElement, event: string, timeoutMs = 15000) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("timeout")), timeoutMs);
    const onEvent = () => finish();
    const onError = () => finish(new Error("video error"));
    function finish(error?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(event, onEvent);
    target.addEventListener("error", onError);
  });
}

/** Prehliadač má pre aktuálnu pozíciu dekódovanú snímku. */
const hasFrame = (video: HTMLVideoElement) => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;

/**
 * Snímka z videa ako JPEG na poster (server z nej spraví WebP). Transkód na serveri nerobíme,
 * takže ak prehliadač video nevie dekódovať (napr. HEVC vo Firefoxe), vráti `null` a video
 * sa nahrá bez posteru.
 *
 * iOS Safari mimo DOM a bez prehrávania dáta nenačíta (`loadeddata` nepríde, `preload`
 * ignoruje). Preto len metadáta, potom posun na snímku a ak ani to snímku nedekóduje,
 * krátke stlmené prehranie (`muted` + `playsInline` smie aj bez gesta).
 */
export async function videoPoster(file: File, maxSide = POSTER_SIDE): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.preload = "auto";
  try {
    const metadata = once(video, "loadedmetadata");
    video.src = url;
    await metadata;
    const seeked = once(video, "seeked", 8000);
    // Aj pri krátkom videu posun – až ten prinúti Safari snímku dekódovať.
    video.currentTime = Math.max(posterTime(video.duration), 0.001);
    await seeked.catch(() => {});
    if (!hasFrame(video)) {
      const playing = once(video, "timeupdate", 8000);
      await video.play();
      await playing;
      video.pause();
    }
    if (!hasFrame(video) || !video.videoWidth || !video.videoHeight) return null;
    return await canvasJpeg(video, video.videoWidth, video.videoHeight, maxSide, 0.85);
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * PUT na podpísanú URL s priebehom (fetch priebeh odosielania nehlási). Signál zrušený ešte
 * pred štartom (napr. počas podpisovania) upload vôbec nezačne – `abort` už znova nepríde.
 */
export function putWithProgress(url: string, file: File, type: string, onProgress: (fraction: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    const abort = () => xhr.abort();
    signal?.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal?.removeEventListener("abort", abort);
    xhr.send(file);
  });
}
