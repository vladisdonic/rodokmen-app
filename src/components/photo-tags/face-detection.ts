"use client";

import type { FaceDetector } from "@mediapipe/tasks-vision";
import { detectionTiles, mergeFaces, padBox, type Box } from "@/lib/photo-tags";
import { silenceTelemetry } from "./mediapipe-telemetry";

/** Model aj wasm sú na vlastnej doméne (public/), fotka neopúšťa prehliadač a telemetria je vypnutá. */
const WASM_PATH = "/mediapipe";
const MODEL_PATH = "/models/blaze_face_short_range.tflite";
/** Najdlhšia strana výrezu (px). Model vidí 128 px, ale pri 256 px už na starých fotkách prehliadal tváre. */
const TILE_PX = 640;

let detector: Promise<FaceDetector> | null = null;

function loadDetector() {
  detector ??= (async () => {
    const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    // CPU: na jednu fotku dosť rýchle (~0,5 s) a výsledky nezávisia od grafickej karty (GPU dávalo
    // na starých fotkách iné skóre a nie všade je k dispozícii).
    const created = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
      runningMode: "IMAGE",
      // Slabšie nálezy filtruje až mergeFaces (zopakovanie vo viacerých výrezoch).
      minDetectionConfidence: 0.4,
    });
    try {
      silenceTelemetry(created);
    } catch (error) {
      created.close();
      throw error;
    }
    return created;
  })().catch((error) => {
    detector = null;
    throw error;
  });
  return detector;
}

/**
 * Nájde tváre na načítanom obrázku. Prehľadá celú fotku a čoraz jemnejšie výrezy (malé tváre na
 * skupinových fotkách), nálezy zlúči a rámčeky trochu zväčší. Vracia rámčeky v podieloch rozmerov fotky.
 */
export async function detectFaces(image: HTMLImageElement): Promise<Box[]> {
  const faces = await loadDetector();
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || !width || !height) return [];

  const found: { box: Box; score: number }[] = [];
  // Na skupinových fotkách sú tváre malé – jemnejšie mriežky ich zväčšia (pri 2000 px ~0,5 s na CPU).
  const grids = Math.max(width, height) > 1200 ? [1, 2, 3, 4, 5] : [1, 2, 3];
  for (const grid of grids) {
    for (const tile of detectionTiles([grid], 0.25)) {
      const sourceWidth = tile.w * width;
      const sourceHeight = tile.h * height;
      const scale = Math.min(1, TILE_PX / Math.max(sourceWidth, sourceHeight));
      canvas.width = Math.round(sourceWidth * scale);
      canvas.height = Math.round(sourceHeight * scale);
      context.imageSmoothingQuality = "high"; // zmena rozmerov plátna nastavenie resetuje
      context.drawImage(image, tile.x * width, tile.y * height, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      for (const detection of faces.detect(canvas).detections) {
        const box = detection.boundingBox;
        if (!box) continue;
        found.push({
          score: detection.categories[0]?.score ?? 0,
          box: {
            x: tile.x + (box.originX / canvas.width) * tile.w,
            y: tile.y + (box.originY / canvas.height) * tile.h,
            w: (box.width / canvas.width) * tile.w,
            h: (box.height / canvas.height) * tile.h,
          },
        });
      }
    }
    // Nechať prehliadač dýchať medzi mriežkami (tlačidlo „Hľadám…“ sa má prekresliť).
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return mergeFaces(found).map((box) => padBox(box, 0.3));
}
