import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { LayoutNode } from "@shared/layout";
import type { Theme } from "@shared/themes";

export interface InlineEditorProps {
  node: LayoutNode;
  theme: Theme;
  onCommit: (text: string) => void;
  onCancel: () => void;
  onCommitAndAddChild: (text: string) => void;
}

export function InlineEditor({
  node,
  theme,
  onCommit,
  onCancel,
  onCommitAndAddChild,
}: InlineEditorProps) {
  const { topic, depth } = node;
  const [value, setValue] = useState(topic.text);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const valueRef = useRef(value);
  const committedRef = useRef(false);
  const mountedRef = useRef(false);
  const callbacksRef = useRef({ onCommit, onCancel, onCommitAndAddChild });

  valueRef.current = value;

  useEffect(() => {
    callbacksRef.current = { onCommit, onCancel, onCommitAndAddChild };
  });

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      // React StrictMode replays effects in development. Defer the commit so a
      // replay (which sets mountedRef back to true) does not end editing.
      queueMicrotask(() => {
        if (mountedRef.current || committedRef.current) return;
        committedRef.current = true;
        callbacksRef.current.onCommit(valueRef.current);
      });
    };
  }, []);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    input.focus();
    input.select();
  }, []);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    input.style.height = "0px";
    input.style.height = `${input.scrollHeight}px`;
  }, [value]);

  const commit = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCommit(valueRef.current);
  };

  const cancel = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    onCancel();
  };

  const shape = topic.style?.shape;
  const boxed = depth <= 1 || shape === "rounded" || shape === "capsule";
  const capsule = shape === "capsule";
  const level = theme.level1;

  const width = Math.max(node.w, depth === 0 ? 240 : 180);

  const wrapperStyle: CSSProperties = {
    position: "absolute",
    left: node.x,
    top: node.y,
    width,
    background:
      depth === 0
        ? "transparent"
        : boxed
          ? (topic.style?.fill ?? level.background)
          : theme.canvas,
    border:
      depth === 0
        ? "none"
        : boxed
          ? `${level.borderWidth}px solid ${theme.selection}`
          : `1px solid ${theme.selection}`,
    borderRadius: depth === 0 ? 8 : capsule ? 999 : boxed ? 8 : 4,
    boxShadow:
      depth === 0
        ? "none"
        : "0 0 0 3px rgba(59, 130, 246, 0.16)",
    padding:
      depth === 0
        ? "0"
        : boxed
          ? `${depth === 1 ? level.paddingY : 5}px ${depth === 1 ? level.paddingX : 10}px`
          : "2px 4px",
  };

  const textStyle: CSSProperties = {
    display: "block",
    width: "100%",
    margin: 0,
    padding: 0,
    border: 0,
    outline: "none",
    resize: "none",
    overflow: "hidden",
    background: "transparent",
    color:
      depth === 0
        ? theme.root.text
        : (topic.style?.text ??
          (boxed ? level.text : theme.plain.text)),
    fontSize:
      topic.style?.fontSize ??
      (depth === 0
        ? 24
        : depth === 1
          ? level.fontSize
          : 13),
    fontWeight:
      depth === 0 || topic.style?.bold
        ? 700
        : depth === 1
          ? level.fontWeight
          : 400,
    lineHeight: depth === 0 ? 1.15 : 1.35,
    fontFamily: "inherit",
  };

  return (
    <div
      data-inline-editor
      className="absolute z-20"
      style={wrapperStyle}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <textarea
        ref={inputRef}
        value={value}
        rows={1}
        placeholder="New topic"
        spellCheck={false}
        style={textStyle}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          event.stopPropagation();

          if (event.key === "Escape") {
            event.preventDefault();
            cancel();
            return;
          }

          if (event.key === "Tab") {
            event.preventDefault();
            if (committedRef.current) return;
            committedRef.current = true;
            onCommitAndAddChild(valueRef.current);
            return;
          }

          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            commit();
          }
        }}
      />
    </div>
  );
}
