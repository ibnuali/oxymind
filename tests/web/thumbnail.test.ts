import { it, expect, vi } from "vitest";
import { createThumbnailWriter } from "../../src/features/editor/persist/thumbnail";
import { richDoc } from "../fixtures/documents";
it("a restore queues the latest thumbnail behind an older upload and bypasses throttle", async () => {
  let finish!: () => void;
  const write = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          finish = r;
        }),
    )
    .mockResolvedValue(undefined);
  const writer = createThumbnailWriter(write);
  const old = richDoc(),
    restored = { ...old, title: "restored" };
  writer.request(old);
  writer.request(restored, true);
  expect(write).toHaveBeenCalledTimes(1);
  finish();
  await writer.settle();
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[1]![0]).toBe(restored);
  writer.request(old);
  await writer.settle();
  expect(write).toHaveBeenCalledTimes(2);
  writer.dispose();
});
