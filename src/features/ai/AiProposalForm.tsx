import { useCallback, useEffect, useRef, useState } from "react";
import {
  validateAiProposal,
  type AiRequest,
  type AiProposal,
  type AiStatus,
} from "@shared/ai";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { AiPreview } from "./AiPreview";
export function AiProposalForm({
  scope,
  input,
  context,
  onAccept,
  acceptLabel,
  busy = false,
}: {
  scope: string;
  input:
    | Omit<Extract<AiRequest, { mode: "expand" }>, "prompt">
    | { mode: "generate" }
    | null;
  context?: string;
  onAccept: (p: AiProposal) => void;
  acceptLabel: string;
  busy?: boolean;
}) {
  const [prompt, setPrompt] = useState("");
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<{
    scope: string;
    value: AiProposal;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const statusSequence = useRef(0);
  const sequence = useRef(0),
    request = useRef<AbortController | null>(null),
    latestScope = useRef(scope),
    mounted = useRef(true);
  latestScope.current = scope;
  const refreshStatus = useCallback((reportError = false) => {
    // Inference can consume quota; its completion/cancel refresh owns that update.
    if (request.current) return;
    const id = ++statusSequence.current;
    api.ai.status().then(
      (s) => {
        if (mounted.current && id === statusSequence.current) setStatus(s);
      },
      () => {
        if (reportError && mounted.current && id === statusSequence.current)
          setError("AI status could not be loaded. Reopen this view to retry.");
      },
    );
  }, []);
  const cancel = useCallback(() => {
    const wasPending = !!request.current;
    ++sequence.current;
    request.current?.abort();
    request.current = null;
    setPending(false);
    setProposal(null);
    if (wasPending) refreshStatus();
  }, [refreshStatus]);
  useEffect(() => {
    mounted.current = true;
    refreshStatus(true);
    let timer: ReturnType<typeof setTimeout>;
    const scheduleRollover = () => {
      const now = Date.now();
      const nextUtcDay = (Math.floor(now / 86_400_000) + 1) * 86_400_000;
      timer = setTimeout(() => {
        refreshStatus();
        scheduleRollover();
      }, nextUtcDay - now);
    };
    const onFocus = () => refreshStatus();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshStatus();
    };
    scheduleRollover();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      mounted.current = false;
      statusSequence.current++;
      sequence.current++;
      request.current?.abort();
      request.current = null;
    };
  }, [refreshStatus]);
  useEffect(() => {
    cancel();
    setError("");
  }, [scope, cancel]);
  const generate = async () => {
    if (
      request.current ||
      busy ||
      !input ||
      !status?.enabled ||
      !status.remainingToday ||
      !prompt.trim() ||
      prompt.length > 4000
    )
      return;
    const controller = new AbortController(),
      id = ++sequence.current,
      capturedScope = scope;
    statusSequence.current++;
    request.current = controller;
    setPending(true);
    setProposal(null);
    setError("");
    try {
      const result = await api.ai.propose(
        { ...input, prompt } as AiRequest,
        controller.signal,
      );
      if (
        !mounted.current ||
        id !== sequence.current ||
        capturedScope !== latestScope.current
      )
        return;
      setProposal({
        scope: capturedScope,
        value: validateAiProposal(result.proposal, input.mode),
      });
      setStatus((s) =>
        s ? { ...s, remainingToday: result.remainingToday } : s,
      );
    } catch (e) {
      if (
        mounted.current &&
        id === sequence.current &&
        capturedScope === latestScope.current
      ) {
        setError(
          e instanceof Error
            ? e.message
            : "AI request failed. Generate again to retry.",
        );
      }
    } finally {
      if (mounted.current && id === sequence.current) {
        request.current = null;
        setPending(false);
        // Failures and cancellations can consume an attempt; do not retry inference.
        refreshStatus();
      }
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-chrome-muted">
        {context ??
          "Only your prompt is sent to Workers AI. Nothing is saved until you confirm Create map."}
      </p>
      <p className="text-xs text-chrome-muted">
        Up to 100 new topics and 8 levels. 20 attempts per user / 200 globally
        each UTC day; failures and cancellation can count. A request times out
        after 30 seconds. No automatic retry.
      </p>
      {!status ? (
        <p role="status">Checking AI availability…</p>
      ) : !status.enabled ? (
        <p role="status">AI is unavailable. You can keep editing normally.</p>
      ) : (
        <p role="status">
          {status.remainingToday} attempts remaining today (UTC).
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
        className="space-y-3"
      >
        <label className="block text-sm">
          Prompt
          <textarea
            aria-label="Prompt"
            rows={4}
            maxLength={4000}
            value={prompt}
            disabled={busy}
            onChange={(e) => {
              cancel();
              setPrompt(e.target.value);
              setError("");
            }}
            className="mt-1 block w-full rounded border border-chrome-border bg-white p-2 text-chrome-text"
          />
        </label>
        <Button
          type="submit"
          disabled={
            busy ||
            pending ||
            !input ||
            !status?.enabled ||
            !status.remainingToday ||
            !prompt.trim()
          }
        >
          Generate
        </Button>
        {pending || proposal ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={cancel}
          >
            Cancel
          </Button>
        ) : null}
      </form>
      {pending ? <p role="status">Generating suggestion…</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
      {proposal && proposal.scope === scope ? (
        <>
          <AiPreview proposal={proposal.value} />
          <Button
            disabled={busy}
            onClick={() => {
              onAccept(proposal.value);
            }}
          >
            {acceptLabel}
          </Button>
        </>
      ) : null}
    </div>
  );
}
