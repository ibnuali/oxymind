import { useRef, useState } from "react";
import { Overlay } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
export function MobileTopicEditor({
  initialText,
  onSave,
  onCancel,
}: {
  initialText: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialText),
    done = useRef(false);
  const cancel = () => {
    if (done.current) return;
    done.current = true;
    onCancel();
  };
  return (
    <Overlay
      open
      title="Edit topic"
      placement="center"
      onClose={cancel}
      className="w-full max-w-xl"
    >
      <label className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        Topic text
        <textarea
          aria-label="Topic text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={6}
          className="min-h-16 w-full resize-y overflow-y-auto rounded border border-dash-border bg-dash-bg p-3 text-base"
          style={{ fontSize: 16 }}
        />
      </label>
      <div className="mt-3 flex shrink-0 flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          className="min-h-11 min-w-11"
          onClick={cancel}
        >
          Cancel
        </Button>
        <Button
          className="min-h-11 min-w-11"
          onClick={() => {
            if (done.current) return;
            done.current = true;
            onSave(value);
          }}
        >
          Save
        </Button>
      </div>
    </Overlay>
  );
}
