import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Link2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, api } from "@/lib/api";
import { queryKeys } from "@/lib/queries";

export function ShareDialog({
  open,
  mapId,
  title,
  initialToken,
  onClose,
}: {
  open: boolean;
  mapId: string;
  title: string;
  initialToken: string | null;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setToken(initialToken);
  }, [initialToken]);

  const url = token
    ? `${window.location.origin}/s/${token}`
    : "";

  const updateCache = (nextToken: string | null) => {
    void client.invalidateQueries({ queryKey: ["maps"] });
    client.setQueryData(
      queryKeys.map(mapId),
      (current: { shareToken?: string | null } | undefined) =>
        current ? { ...current, shareToken: nextToken } : current,
    );
  };

  const createLink = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.maps.share(mapId);
      setToken(result.token);
      setCopied(false);
      updateCache(result.token);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Could not create a share link.",
      );
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.maps.unshare(mapId);
      setToken(null);
      setCopied(false);
      updateCache(null);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Could not stop sharing.",
      );
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy failed. Select the link and copy it manually.");
    }
  };

  return (
    <Modal
      open={open}
      title="Share map"
      description={`Invite people to view “${title}” with a read-only link.`}
      onClose={onClose}
      className="max-w-md"
      footer={
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      {!token ? (
        <div className="space-y-4">
          <p className="text-[12px] leading-relaxed text-dash-muted">
            Anyone with the link can open the map in a read-only viewer. They
            cannot edit, and you can revoke access at any time.
          </p>
          <Button
            className="w-full"
            disabled={busy}
            onClick={() => void createLink()}
          >
            <Link2 className="size-4" />
            {busy ? "Creating…" : "Create share link"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium text-dash-muted">
              Read-only link
            </span>
            <div className="flex gap-2">
              <input
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
                className="h-9 min-w-0 flex-1 rounded-lg border border-dash-border bg-dash-bg/60 px-3 text-[12px] text-dash-text outline-none"
              />
              <Button
                size="sm"
                variant="outline"
                aria-label="Copy link"
                onClick={() => void copy()}
              >
                <Copy className="size-3.5" />
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </label>

          <div className="flex items-center gap-2">
            <a
              href={`/s/${token}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dash-border bg-dash-elevated/70 px-3 text-[12px] text-dash-text hover:bg-dash-elevated"
            >
              <ExternalLink className="size-3.5" />
              Open viewer
            </a>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto text-red-300 hover:text-red-200"
              disabled={busy}
              onClick={() => void revoke()}
            >
              <Trash2 className="size-3.5" />
              {busy ? "Stopping…" : "Stop sharing"}
            </Button>
          </div>
        </div>
      )}

      {error ? (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
