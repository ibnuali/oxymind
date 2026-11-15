export const leaf = (text = "Ideas") => ({ text, children: [] });
export const generated = {
  mode: "generate" as const,
  title: "Learning / Belajar",
  root: leaf("Belajar"),
};
export const expanded = {
  mode: "expand" as const,
  children: [leaf("Practice")],
};
