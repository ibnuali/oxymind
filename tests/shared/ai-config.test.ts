import { expect, test } from "vitest";
import { readAiConfig } from "../../shared/ai-config";
test("binding requires explicit evaluation stage/model/flag; production and ordinary dev stay off", () => {
  const configured = {
    AI_ENABLED: "true",
    AI_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  };
  for (const stage of [undefined, "prod", "production", "dev_local"])
    expect(readAiConfig({ ...configured, ALCHEMY_STAGE: stage }).enabled).toBe(
      false,
    );
  expect(
    readAiConfig({ ...configured, ALCHEMY_STAGE: "ai_evaluation" }).enabled,
  ).toBe(true);
  expect(
    readAiConfig({
      ...configured,
      ALCHEMY_STAGE: "ai_evaluation",
      AI_MODEL: "unapproved",
    }).enabled,
  ).toBe(false);
  expect(
    readAiConfig({
      ...configured,
      ALCHEMY_STAGE: "ai_evaluation",
      AI_ENABLED: "false",
    }).enabled,
  ).toBe(false);
});
