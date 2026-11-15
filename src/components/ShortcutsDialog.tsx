import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

const SHORTCUTS = [
  ["Tab", "Add a subtopic"],
  ["Enter", "Add a sibling topic"],
  ["Shift + Tab", "Outdent"],
  ["F2 / double-click", "Edit topic text"],
  ["Enter / Escape while editing", "Commit / cancel"],
  ["Delete / Backspace", "Delete selected topics"],
  ["Arrow keys", "Move between parent, children, siblings"],
  ["Cmd/Ctrl + Z", "Undo"],
  ["Shift + Cmd/Ctrl + Z", "Redo"],
  ["Cmd/Ctrl + C / X / V", "Copy, cut, paste subtopics"],
  ["Cmd/Ctrl + A", "Select all siblings"],
  ["Mouse drag", "Reparent or reorder a topic"],
  ["Click canvas", "Clear selection"],
  ["?" , "Open this shortcut list"],
] as const;

export function ShortcutsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title="Keyboard shortcuts"
      description="Work on the map without reaching for the mouse."
      onClose={onClose}
      className="max-w-md"
      footer={
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-dash-border">
        <table className="w-full text-left text-[12px]">
          <tbody>
            {SHORTCUTS.map(([keys, action]) => (
              <tr
                key={keys}
                className="border-b border-dash-border/70 last:border-0"
              >
                <th
                  scope="row"
                  className="w-1/2 px-3 py-2 align-top font-medium text-dash-text"
                >
                  <kbd className="rounded border border-dash-border bg-dash-bg px-1.5 py-0.5 font-mono text-[10px] text-dash-muted">
                    {keys}
                  </kbd>
                </th>
                <td className="px-3 py-2 align-top text-dash-muted">
                  {action}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
