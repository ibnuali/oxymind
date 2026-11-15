import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { proposalToDoc, type AiProposal } from "@shared/ai";
import { useImportMap } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { AiProposalForm } from "./AiProposalForm";
export default function AiPage() {
  const create = useImportMap(),
    navigate = useNavigate();
  const [confirmation, setConfirmation] = useState<Extract<
      AiProposal,
      { mode: "generate" }
    > | null>(null),
    [error, setError] = useState("");
  const creating = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const confirm = async () => {
    if (!confirmation || creating.current) return;
    creating.current = true;
    setError("");
    try {
      const doc = proposalToDoc(
        confirmation,
        (k) => `${k}_${crypto.randomUUID()}`,
      );
      const { map } = await create.mutateAsync({ doc });
      if (mounted.current) navigate(`/map/${map.id}`);
    } catch {
      if (mounted.current)
        setError(
          "Could not create this map. Your current maps are unchanged. Try again.",
        );
    } finally {
      creating.current = false;
    }
  };
  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 p-5 text-chrome-text">
      <Link to="/" className="text-brand">
        Back to workspace
      </Link>
      <h1 className="text-2xl font-semibold">Create with AI</h1>
      <AiProposalForm
        scope="generate"
        input={{ mode: "generate" }}
        acceptLabel="Create map"
        busy={create.isPending || !!confirmation}
        onAccept={(p) => {
          if (p.mode === "generate") setConfirmation(p);
        }}
      />
      {confirmation ? (
        <Modal
          title="Create this map?"
          open
          onClose={() => {
            if (!creating.current) setConfirmation(null);
          }}
        >
          <p className="mb-4">
            Create a new map named “{confirmation.title}” from this proposal?
          </p>
          <Button disabled={create.isPending} onClick={() => void confirm()}>
            Confirm create
          </Button>
          <Button
            variant="outline"
            disabled={create.isPending}
            onClick={() => setConfirmation(null)}
          >
            Back to preview
          </Button>
          {error ? <p role="alert">{error}</p> : null}
        </Modal>
      ) : null}
    </main>
  );
}
