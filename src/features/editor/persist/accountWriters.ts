import { draftRepository } from "./draftRepository";
import type { SaveController } from "./saveController";
const writers = new Map<SaveController, string>();
export function registerWriter(userId: string, c: SaveController) {
  writers.set(c, userId);
  return () => {
    writers.delete(c);
  };
}
export async function logoutDrafts(
  userId: string,
  confirm: (message: string) => boolean,
) {
  const active = [...writers].filter(([, u]) => u === userId).map(([c]) => c);
  let hasDrafts = true;
  try {
    hasDrafts =
      (await draftRepository.list(userId)).length > 0 ||
      active.some((c) => c.isDirty());
  } catch {
    /* Ask before discarding if storage cannot be inspected. */
  }
  if (
    !confirm(
      hasDrafts
        ? "Some changes are not saved to the server. Log out and discard local drafts for this account in all tabs?"
        : "Log out and discard any local drafts for this account in other tabs?",
    )
  )
    return false;
  for (const c of active) c.pause();
  await Promise.all(active.map((c) => c.dispose()));
  // The account fence lives in the same IDB transaction as deletion: late tab writes cannot recreate drafts.
  await draftRepository.clearUser(userId);
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("oxymind-account");
    channel.postMessage({ logout: userId });
    channel.close();
  }
  return true;
}
