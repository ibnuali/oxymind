import type { Doc } from "@shared/doc";

export function buildAutosavePayload(doc: Doc, baseVersion: number) {
  // The server derives metadata from doc.title; the separate rename field trims
  // titles and rejects blank values that are valid in the document contract.
  return { doc, baseVersion };
}
