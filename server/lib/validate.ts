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

export const updateMapSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    doc: z.unknown().optional(),
    starred: z.boolean().optional(),
    baseVersion: z.number().int().positive().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.doc !== undefined ||
      value.starred !== undefined,
    { message: "No fields to update" },
  )
  .refine(
    (value) =>
      (value.doc === undefined && value.title === undefined) ||
      value.baseVersion !== undefined,
    { message: "baseVersion is required for document changes" },
  );

export const importMapSchema = z.strictObject({ doc: z.unknown() });
