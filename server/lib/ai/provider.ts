import type { AiRequest } from "../../../shared/ai";
export interface AiProvider {
  generate(input: AiRequest, signal: AbortSignal): Promise<unknown>;
}
// A binding may continue upstream; settle locally and attach rejection handlers to late work.
export function abortable<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      cleanup();
      reject(new Error("AI_ABORTED"));
    };
    const cleanup = () => signal.removeEventListener("abort", abort);
    work.then(
      (v) => {
        cleanup();
        signal.aborted ? reject(new Error("AI_ABORTED")) : resolve(v);
      },
      () => {
        cleanup();
        reject(new Error("AI_PROVIDER_FAILED"));
      },
    );
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}
