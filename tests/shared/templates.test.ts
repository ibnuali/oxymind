import { describe, expect, it } from "vitest";
import {
  TEMPLATE_CATALOG,
  TEMPLATE_IDS,
  createDocFromTemplate,
} from "@shared/templates";
import { findTopic } from "@shared/tree";

describe("template catalog", () => {
  it("has a unique id for every template", () => {
    expect(TEMPLATE_CATALOG).toHaveLength(TEMPLATE_IDS.length);
    expect(new Set(TEMPLATE_CATALOG.map((item) => item.id)).size).toBe(
      TEMPLATE_CATALOG.length,
    );
  });
});

describe("createDocFromTemplate", () => {
  it("builds a welcome map that belongs to the new map id", () => {
    const doc = createDocFromTemplate("welcome", "map_123");

    expect(doc.id).toBe("map_123");
    expect(doc.title).toBe("Welcome to Oxymind");
    expect(doc.sheets).toHaveLength(1);
    expect(doc.sheets[0]?.root.note).toBeDefined();
    expect(doc.sheets[0]?.summaries).toHaveLength(1);
    expect(doc.sheets[0]?.relationships).toHaveLength(1);
  });

  it("uses a custom title for blank maps", () => {
    const doc = createDocFromTemplate("blank", "map_blank", "My plan");

    expect(doc.id).toBe("map_blank");
    expect(doc.title).toBe("My plan");
    expect(doc.sheets[0]?.title).toBe("My plan");
    expect(doc.sheets[0]?.root.text).toBe("Central Topic");
  });

  it("builds meeting and project templates", () => {
    const meeting = createDocFromTemplate("meeting", "map_meeting");
    const project = createDocFromTemplate("project", "map_project");

    expect(findTopic(meeting.sheets[0]!.root, "m-agenda")?.text).toBe("Agenda");
    expect(findTopic(project.sheets[0]!.root, "p-milestones")?.text).toBe(
      "Milestones",
    );
  });

  it("returns fresh topic objects on every call", () => {
    const first = createDocFromTemplate("welcome", "map_a");
    const second = createDocFromTemplate("welcome", "map_b");

    const firstRoot = first.sheets[0]!.root;
    const secondRoot = second.sheets[0]!.root;
    expect(firstRoot).not.toBe(secondRoot);

    firstRoot.text = "Changed";
    expect(secondRoot.text).toBe("Welcome to Oxymind");
  });
});
