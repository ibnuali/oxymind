import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useOrganization, useOrganizationMutation } from "@/lib/queries";
import { confirmMetadataDelete } from "./workspaceSelection";
export function OrganizationDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<"folders" | "tags">("folders");
  const [editing, setEditing] = useState<string | null>(null),
    [name, setName] = useState(""),
    [error, setError] = useState("");
  const folders = useOrganization("folders"),
    tags = useOrganization("tags");
  const query = kind === "folders" ? folders : tags,
    mutation = useOrganizationMutation();
  async function save() {
    if (mutation.isPending) return;
    setError("");
    try {
      await mutation.mutateAsync({
        kind,
        type: editing ? "rename" : "create",
        id: editing ?? undefined,
        name,
      });
      setEditing(null);
      setName("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal
      open
      title="Manage folders and tags"
      description="Deleting a folder or tag preserves every map."
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      className="max-h-[90dvh] overflow-y-auto"
      footer={
        <Button
          variant="outline"
          disabled={mutation.isPending}
          onClick={onClose}
        >
          Done
        </Button>
      }
    >
      <div className="flex gap-2" role="group" aria-label="Organization type">
        {(["folders", "tags"] as const).map((value) => (
          <Button
            key={value}
            disabled={mutation.isPending}
            size="sm"
            variant={value === kind ? "primary" : "outline"}
            onClick={() => {
              setKind(value);
              setEditing(null);
              setName("");
              setError("");
            }}
          >
            {value === "folders" ? "Folders" : "Tags"}
          </Button>
        ))}
      </div>
      <form
        className="my-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="min-w-0 flex-1">
          {editing ? "Rename" : "New"} {kind === "folders" ? "folder" : "tag"}
          <input
            aria-label="Name"
            disabled={mutation.isPending}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded border border-dash-border bg-dash-bg p-2"
          />
        </label>
        <Button type="submit" disabled={mutation.isPending || !name.trim()}>
          {mutation.isPending ? "Saving…" : editing ? "Save" : "Create"}
        </Button>
        {editing ? (
          <Button
            type="button"
            disabled={mutation.isPending}
            variant="outline"
            onClick={() => {
              setEditing(null);
              setName("");
            }}
          >
            Cancel rename
          </Button>
        ) : null}
      </form>
      {error ? (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      ) : null}
      {query.isPending ? (
        <p>Loading…</p>
      ) : query.isError ? (
        <div role="alert">
          {query.error.message}
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </div>
      ) : query.data?.length === 0 ? (
        <p>No {kind} yet.</p>
      ) : (
        <ul className="space-y-2">
          {query.data?.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-2 border-b border-dash-border py-2"
            >
              <span className="min-w-0 flex-1 break-words">{item.name}</span>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  setEditing(item.id);
                  setName(item.name);
                }}
              >
                Rename
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  void confirmMetadataDelete(
                    kind === "folders" ? "folder" : "tag",
                    (message) => window.confirm(message),
                    () =>
                      mutation.mutateAsync({
                        kind,
                        type: "delete",
                        id: item.id,
                      }),
                  )
                    .then((deleted) => {
                      if (deleted && editing === item.id) {
                        setEditing(null);
                        setName("");
                      }
                    })
                    .catch((e) => setError(e.message));
                }}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
