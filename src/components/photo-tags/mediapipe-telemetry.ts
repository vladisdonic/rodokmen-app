type Sender = { i: unknown[]; h?: ReturnType<typeof setInterval>; error?: Error; flush: () => void };

/**
 * MediaPipe Tasks pri každej úlohe zakladá logger, ktorý každých 60 s a pri `close()` posiela
 * štatistiky použitia (úloha, verzia, časy – bez obrazu) na odml.pa.googleapis.com. Verzia 1.1.1 ho
 * nedovolí vypnúť, preto ho hneď po vytvorení úlohy umlčíme: chyba v loggeri znamená, že nič nepridá
 * ani neodošle. Logger je v súkromných poliach (`task.o.m`); ak ho nenájdeme (iná verzia knižnice),
 * radšej detekciu nespustíme, než by fotky odchádzali s telemetriou.
 */
export function silenceTelemetry(task: unknown) {
  const sender = (task as { o?: { m?: Partial<Sender> } }).o?.m;
  if (!sender || typeof sender.flush !== "function" || !Array.isArray(sender.i)) {
    throw new Error("MediaPipe: telemetriu sa nepodarilo vypnúť (neznáma verzia knižnice).");
  }
  if (sender.h !== undefined) clearInterval(sender.h);
  sender.h = undefined;
  sender.i.length = 0;
  sender.error = new Error("Telemetria je vypnutá.");
}
