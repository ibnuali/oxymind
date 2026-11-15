import { z } from "zod";
import { TEMPLATE_IDS } from "../../shared/templates";

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().max(254).email(),
  password: z.string().min(8).max(128),
  turnstileToken: z.string().trim().max(4096).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(128),
  turnstileToken: z.string().trim().max(4096).optional(),
});

export const createMapSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  templateId: z.enum(TEMPLATE_IDS).optional(),
});

const docSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  title: z.string().max(200),
  themeId: z.string().min(1).max(50),
  sheets: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().max(200),
        layout: z.enum(["unbalanced", "balanced", "org"]),
        root: z.any(),
        relationships: z.array(z.any()),
        summaries: z.array(z.any()),
        boundaries: z.array(z.any()),
      }),
    )
    .min(1),
});

export const updateMapSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    doc: docSchema.optional(),
    starred: z.boolean().optional(),
    baseVersion: z.number().int().positive().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.doc !== undefined ||
      value.starred !== undefined,
    { message: "No fields to update" },
  );
