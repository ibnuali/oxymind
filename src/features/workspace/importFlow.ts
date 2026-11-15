import {
  ImportError,
  parseImport,
  type ImportPreview,
  type ImportWarning,
} from "@shared/import";
import type { Doc } from "@shared/doc";
export const MAX_IMPORT_FILE_BYTES = 5_000_000;
export async function prepareImport(file: File): Promise<ImportPreview> {
  if (file.size > MAX_IMPORT_FILE_BYTES)
    throw new ImportError("Choose a file of 5,000,000 bytes or smaller");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["json", "md", "markdown"].includes(extension))
    throw new ImportError(
      "Choose an Oxymind .json or outline .md/.markdown file",
    );
  return parseImport(
    await file.text(),
    extension === "json" ? "json" : "markdown",
    file.name,
  );
}
export function importErrorMessage(error: unknown): string {
  if (error instanceof ImportError)
    return [
      error.message,
      ...error.issues.map(
        (i) => `${i.path.join(".") || "document"}: ${i.message}`,
      ),
    ].join("\n");
  if (error instanceof Error) {
    const details = (
      error as {
        details?: { issues?: { path?: unknown[]; message?: string }[] };
      }
    ).details;
    return [
      error.message,
      ...(details?.issues ?? []).map(
        (i) =>
          `${i.path?.join(".") || "document"}: ${i.message ?? "Invalid value"}`,
      ),
    ].join("\n");
  }
  return "Could not import this file";
}
type ImportResult = { map: { id: string }; warnings: ImportWarning[] };
type ImportState = {
  preview: ImportPreview | null;
  reading: boolean;
  pending: boolean;
  error: string | null;
};
export class ImportFlow {
  private state: ImportState = {
    preview: null,
    reading: false,
    pending: false,
    error: null,
  };
  private listeners = new Set<() => void>();
  private generation = 0;
  constructor(
    private readonly create: (input: { doc: Doc }) => Promise<ImportResult>,
  ) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(change: Partial<ImportState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((fn) => fn());
  }
  async select(file: File) {
    if (this.state.pending) return;
    const generation = ++this.generation;
    this.update({ preview: null, reading: true, error: null });
    try {
      const preview = await prepareImport(file);
      if (generation === this.generation)
        this.update({ preview, reading: false });
    } catch (error) {
      if (generation === this.generation)
        this.update({ reading: false, error: importErrorMessage(error) });
    }
  }
  cancel(): boolean {
    if (this.state.pending) return false;
    this.generation++;
    this.update({ preview: null, reading: false, error: null });
    return true;
  }
  async submit(): Promise<ImportResult | null> {
    if (this.state.pending || this.state.reading || !this.state.preview)
      return null;
    this.update({ pending: true, error: null });
    try {
      return await this.create({ doc: this.state.preview!.doc });
    } catch (error) {
      this.update({
        error: `${importErrorMessage(error)}\nCheck your workspace before retrying manually; the request may have succeeded.`,
      });
      return null;
    } finally {
      this.update({ pending: false });
    }
  }
}
