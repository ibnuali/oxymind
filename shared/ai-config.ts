// Infrastructure opt-in is restricted to a named evaluation stage; production stays off.
export function readAiConfig(env: Record<string, string | undefined>): {
  enabled: boolean;
  model: string;
} {
  const enabled =
    env.ALCHEMY_STAGE === "ai_evaluation" &&
    env.AI_ENABLED === "true" &&
    env.AI_MODEL === "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  return { enabled, model: enabled ? env.AI_MODEL! : "" };
}
