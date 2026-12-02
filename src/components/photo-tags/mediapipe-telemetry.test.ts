import { afterEach, describe, expect, it, vi } from "vitest";
import { silenceTelemetry } from "./mediapipe-telemetry";

/** Tvar loggera v @mediapipe/tasks-vision 1.1.1: task.o (session logger) .m (odosielač). */
function fakeTask() {
  const sent: unknown[] = [];
  const sender = {
    i: [{ event: "init" }] as unknown[],
    h: setInterval(() => sender.flush(), 60_000) as ReturnType<typeof setInterval> | undefined,
    error: undefined as Error | undefined,
    flush() {
      if (this.error || this.i.length === 0) return;
      sent.push(...this.i);
      this.i = [];
    },
  };
  return { task: { o: { m: sender } }, sender, sent };
}

describe("silenceTelemetry", () => {
  afterEach(() => vi.useRealTimers());

  it("zahodí čakajúce záznamy, zastaví odosielanie a nič neodíde ani pri zatvorení", () => {
    vi.useFakeTimers();
    const { task, sender, sent } = fakeTask();
    silenceTelemetry(task);
    sender.i.push({ event: "detect" }); // knižnica pri chybe už nič nepridá, ale ani flush nesmie poslať
    vi.advanceTimersByTime(120_000);
    sender.flush();
    expect(sent).toEqual([]);
    expect(sender.h).toBeUndefined();
  });

  it("pri inej verzii knižnice (logger nenájdený) odmietne pokračovať", () => {
    expect(() => silenceTelemetry({})).toThrow(/telemetri/i);
    expect(() => silenceTelemetry({ o: { m: { flush: "x" } } })).toThrow(/telemetri/i);
  });
});
