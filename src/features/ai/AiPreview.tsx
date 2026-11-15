import type { AiProposal, AiTopic } from "@shared/ai";
function Topics({ topics }: { topics: AiTopic[] }) {
  return (
    <ul className="ml-4 list-disc space-y-1 break-words">
      {topics.map((t, i) => (
        <li key={i}>
          {t.text}
          {t.children.length > 0 ? <Topics topics={t.children} /> : null}
        </li>
      ))}
    </ul>
  );
}
export function AiPreview({ proposal }: { proposal: AiProposal }) {
  return (
    <section
      aria-label="AI proposal preview"
      className="ai-preview space-y-3 break-words rounded-lg border border-chrome-border p-3 text-sm"
    >
      <p className="text-chrome-muted">
        Review this suggestion before applying it.
      </p>
      {proposal.mode === "generate" ? (
        <h2 className="font-semibold">{proposal.title}</h2>
      ) : null}
      <Topics
        topics={
          proposal.mode === "generate" ? [proposal.root] : proposal.children
        }
      />
    </section>
  );
}
