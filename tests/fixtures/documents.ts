import { createDoc, createTopic, type Doc } from "../../shared/doc";
export function richDoc(): Doc {
  const doc = createDoc(
    "Example",
    createTopic(
      "Root",
      {
        id: "root",
        note: "Note",
        link: "https://example.com",
        icon: "brand",
        sticker: "🙂",
        markers: [{ group: "task", value: "done" }],
        style: {
          fill: "#fff",
          border: "#000",
          text: "#123",
          shape: "capsule",
          borderStyle: "dashed",
          bold: true,
          fontSize: 18,
        },
        collapsed: false,
      },
      [
        createTopic("A", { id: "a", side: "left" }),
        createTopic("B", { id: "b" }),
      ],
    ),
    { id: "source" },
  );
  const sheet = doc.sheets[0]!;
  sheet.relationships = [
    { id: "r", fromTopicId: "root", toTopicId: "a", label: "" },
  ];
  sheet.summaries = [
    { id: "s", parentTopicId: "root", childIds: ["a", "b"], text: "Summary" },
  ];
  sheet.boundaries = [{ id: "b", topicId: "a", label: "Boundary" }];
  doc.sheets.push({ ...structuredClone(sheet), id: "sheet2", title: "Second" });
  return doc;
}
export function deepDoc(depth: number): Doc {
  const doc = createDoc("Deep", createTopic("", { id: "0" }));
  let t = doc.sheets[0]!.root;
  for (let i = 1; i < depth; i++) {
    const child = createTopic("", { id: String(i) });
    t.children.push(child);
    t = child;
  }
  return doc;
}
