import {
  SCHEMA_VERSION,
  createDoc,
  createTopic,
  type Doc,
  type Sheet,
  type Topic,
} from "./doc";

export const TEMPLATE_IDS = [
  "blank",
  "welcome",
  "meeting",
  "project",
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export interface TemplateDefinition {
  id: TemplateId;
  name: string;
  description: string;
  accent: string;
}

export const TEMPLATE_CATALOG: TemplateDefinition[] = [
  {
    id: "blank",
    name: "Blank map",
    description: "Start from a single central topic and branch out.",
    accent: "#7c5cff",
  },
  {
    id: "welcome",
    name: "Welcome map",
    description: "A guided tour of the canvas, tools, and shortcuts.",
    accent: "#8b5cf6",
  },
  {
    id: "meeting",
    name: "Meeting notes",
    description: "Agenda, discussion, decisions, and action items.",
    accent: "#3b82f6",
  },
  {
    id: "project",
    name: "Project plan",
    description: "Goals, scope, milestones, risks, and owners.",
    accent: "#22c55e",
  },
];

function topic(
  id: string,
  text: string,
  children: Topic[] = [],
  extra: Partial<Omit<Topic, "children" | "id" | "text">> = {},
): Topic {
  return createTopic(text, { id, ...extra }, children);
}

export function createWelcomeDoc(): Doc {
  const toolbarTopics = [
    topic("w-summary", "Summary"),
    topic("w-note", "Note", [], { icon: "note" }),
    topic("w-image", "Image", [], { icon: "image" }),
    topic("w-task", "Task", [], { icon: "task" }),
    topic("w-marker", "Marker", [], { icon: "marker" }),
  ];

  const root = topic(
    "w-root",
    "Welcome to Oxymind",
    [
      topic("w-create", "Create a mind map in a second", [
        topic("w-jot", "Select a topic and jot down what's in your mind"),
        topic("w-tab", "Press Tab to add a subtopic"),
        topic("w-enter", "Press Enter to add a sibling topic"),
        topic("w-ai", "Let AI help !", [], {
          icon: "sparkles",
          style: {
            shape: "rounded",
            borderStyle: "dashed",
            border: "#a78bfa",
            fill: "#faf7ff",
            bold: true,
          },
        }),
        topic("w-branch", "Grow a branch", [
          topic("w-branch-1", "Subtopic 1"),
          topic("w-branch-2", "Subtopic 2"),
          topic("w-branch-3", "Subtopic 3"),
          topic("w-branch-4", "Subtopic 4"),
        ]),
      ]),
      topic("w-organize", "Organize your contents with these tools", [
        topic(
          "w-explore",
          "Explore the toolbar below to see all the types of content you can insert",
        ),
        ...toolbarTopics,
        topic(
          "w-styles",
          "Find more skeletons, colors and format styles on the sidebar menu",
        ),
      ]),
      topic("w-collaborate", "Co-create with teammates", [
        topic(
          "w-share",
          "Share",
          [
            topic("w-share-invite", "Invite your collaborators", [
              topic("w-share-realtime", "Co-create right now!"),
            ]),
          ],
          {
            icon: "share",
            style: {
              shape: "capsule",
              fill: "#6d3fd6",
              border: "#6d3fd6",
              text: "#ffffff",
              bold: true,
            },
          },
        ),
        topic("w-pitch", "Pitch", [
          topic("w-pitch-present", "Present your ideas to the audience"),
        ]),
        topic("w-comment", "Comment", [
          topic("w-comment-feedback", "Capture valuable feedback from others"),
        ]),
      ]),
    ],
    {
      icon: "brand",
      note: "Here are some basics you might need :)",
    },
  );

  const sheet: Sheet = {
    id: "sheet_welcome",
    title: "Welcome to Oxymind",
    layout: "unbalanced",
    root,
    relationships: [
      {
        id: "w-rel-explore",
        fromTopicId: "w-explore",
        toTopicId: "w-summary",
        label: "Relationship",
      },
    ],
    summaries: [
      {
        id: "w-summary-group",
        parentTopicId: "w-organize",
        childIds: toolbarTopics.map((item) => item.id),
        text: "Summary",
      },
    ],
    boundaries: [],
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    id: "doc_welcome",
    title: "Welcome to Oxymind",
    themeId: "violet",
    sheets: [sheet],
  };
}

function identify(
  doc: Doc,
  mapId: string,
  title: string | undefined,
): Doc {
  const finalTitle = title ?? doc.title;
  return {
    ...doc,
    id: mapId,
    title: finalTitle,
    sheets: doc.sheets.map((sheet, index) => ({
      ...sheet,
      title: index === 0 ? finalTitle : sheet.title,
    })),
  };
}

function createMeetingDoc(): Doc {
  const root = topic(
    "m-root",
    "Meeting Notes",
    [
      topic("m-agenda", "Agenda", [
        topic("m-agenda-1", "Review last week"),
        topic("m-agenda-2", "Priorities for this week"),
      ]),
      topic("m-discussion", "Discussion", [
        topic("m-discussion-1", "Key point"),
        topic("m-discussion-2", "Open question"),
      ]),
      topic("m-decisions", "Decisions", [
        topic("m-decision-1", "Decision and owner"),
      ]),
      topic("m-actions", "Action items", [
        topic("m-action-1", "Owner — follow up", [], {
          markers: [{ group: "task", value: "0" }],
        }),
        topic("m-action-2", "Owner — schedule review", [], {
          markers: [{ group: "task", value: "50" }],
        }),
      ]),
    ],
    { icon: "brand", note: "Date · Attendees" },
  );

  return createDoc("Meeting Notes", root);
}

function createProjectDoc(): Doc {
  const root = topic(
    "p-root",
    "Project Plan",
    [
      topic("p-goals", "Goals", [
        topic("p-goal-1", "Outcome we want to reach"),
      ]),
      topic("p-scope", "Scope", [
        topic("p-scope-in", "In scope"),
        topic("p-scope-out", "Out of scope"),
      ]),
      topic("p-milestones", "Milestones", [
        topic("p-milestone-1", "Milestone 1"),
        topic("p-milestone-2", "Milestone 2"),
      ]),
      topic("p-risks", "Risks", [
        topic("p-risk-1", "Risk and mitigation"),
      ]),
      topic("p-team", "Team", [
        topic("p-owner", "Owner"),
        topic("p-partners", "Partners"),
      ]),
    ],
    { icon: "brand", note: "Owner · Timeline" },
  );

  return createDoc("Project Plan", root);
}

export function createDocFromTemplate(
  templateId: TemplateId,
  mapId: string,
  title?: string,
): Doc {
  switch (templateId) {
    case "welcome":
      return identify(createWelcomeDoc(), mapId, title);
    case "meeting":
      return identify(createMeetingDoc(), mapId, title);
    case "project":
      return identify(createProjectDoc(), mapId, title);
    case "blank":
    default:
      return identify(
        createDoc(
          title ?? "Untitled map",
          topic("b-root", "Central Topic"),
        ),
        mapId,
        title,
      );
  }
}
