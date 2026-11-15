import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ToastProvider";
import { useImportMap } from "@/lib/queries";
import { ImportFlow } from "./importFlow";
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const mutation = useImportMap();
  const navigate = useNavigate();
  const { show } = useToast();
  const [flow] = useState(
    () => new ImportFlow((input) => mutation.mutateAsync(input)),
  );
  const state = useSyncExternalStore(flow.subscribe, flow.getSnapshot);
  const { preview, pending, reading, error } = state;
  const close = () => {
    if (flow.cancel()) onClose();
  };
  const submit = async () => {
    const result = await flow.submit();
    if (result) {
      for (const warning of result.warnings) show(warning.message);
      show("Map imported");
      onClose();
      navigate(`/map/${result.map.id}`);
    }
  };
  return (
    <Modal
      open
      title="Import a map"
      description="Import creates a new map. Choose Oxymind JSON v1 or a Markdown outline, up to 5,000,000 bytes."
      onClose={close}
      className="max-h-[90dvh] max-w-lg overflow-y-auto"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={!preview || pending || reading}
          >
            {pending ? "Importing…" : "Import"}
          </Button>
        </>
      }
    >
      <label className="block text-sm text-dash-text">
        Choose file
        <input
          className="mt-2 block w-full text-sm"
          type="file"
          accept=".json,.md,.markdown"
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void flow.select(file);
          }}
        />
      </label>
      <div aria-live="polite" className="mt-4 space-y-3 text-sm text-dash-text">
        {reading ? <p>Reading file…</p> : null}
        {preview ? (
          <>
            <p className="break-words font-medium">
              {preview.doc.title || "Untitled map"}
            </p>
            <p>
              {preview.sheetCount} sheet(s) · {preview.topicCount} topic(s)
            </p>
            {preview.warnings.length ? (
              <ul className="list-disc space-y-2 pl-5 text-amber-300">
                {preview.warnings.map((w, i) => (
                  <li key={i}>
                    {w.line ? `Line ${w.line}: ` : ""}
                    {w.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="whitespace-pre-wrap break-words text-red-300"
          >
            {error}
          </p>
        ) : null}
      </div>
      <p className="mt-4 text-xs text-dash-muted">
        Images in exported JSON are references only and will be removed.
        Markdown supports headings and bullets with two-space indents; inline
        markup stays plain text. After a timeout, check your workspace before
        retrying.
      </p>
    </Modal>
  );
}
