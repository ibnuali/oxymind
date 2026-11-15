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

it("uploads the latest final save at the trailing throttle boundary", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-16T00:00:00Z"));
  const uploaded: string[] = [];
  const writer = createThumbnailWriter(async (doc) => { uploaded.push(doc.title); });
  try {
    writer.request({ ...richDoc(), title: "first" });
    await writer.settle();
    await vi.advanceTimersByTimeAsync(1000);
    writer.request({ ...richDoc(), title: "intermediate" });
    await vi.advanceTimersByTimeAsync(1000);
    writer.request({ ...richDoc(), title: "final" });
    await writer.settle(); // Waiting for active writes must not block on a 30s timer.
    await vi.advanceTimersByTimeAsync(27999);
    expect(uploaded).toEqual(["first"]);
    await vi.advanceTimersByTimeAsync(1);
    await writer.settle();
    expect(uploaded).toEqual(["first", "final"]);
  } finally { writer.dispose(); vi.useRealTimers(); }
});

it("force cancels a trailing timer and resets the throttle after completion", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const uploaded: string[] = [];
  const writer = createThumbnailWriter(async (doc) => { uploaded.push(doc.title); });
  try {
    writer.request({ ...richDoc(), title: "first" });
    await writer.settle();
    await vi.advanceTimersByTimeAsync(1000);
    writer.request({ ...richDoc(), title: "pending" });
    writer.request({ ...richDoc(), title: "restored" }, true);
    await writer.settle();
    expect(uploaded).toEqual(["first", "restored"]);
    writer.request({ ...richDoc(), title: "after restore" });
    await vi.advanceTimersByTimeAsync(29999);
    expect(uploaded).toEqual(["first", "restored"]);
    await vi.advanceTimersByTimeAsync(1);
    await writer.settle();
    expect(uploaded).toEqual(["first", "restored", "after restore"]);
    expect(vi.getTimerCount()).toBe(0);
  } finally { writer.dispose(); vi.useRealTimers(); }
});

it("coalesces edits during a slow upload and measures delay from its completion", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  let finish!: () => void;
  const uploaded: string[] = [];
  const writer = createThumbnailWriter(async (doc) => {
    uploaded.push(doc.title);
    if (doc.title === "slow") await new Promise<void>((resolve) => { finish = resolve; });
  });
  try {
    writer.request({ ...richDoc(), title: "slow" });
    writer.request({ ...richDoc(), title: "intermediate" });
    writer.request({ ...richDoc(), title: "latest" });
    await vi.advanceTimersByTimeAsync(40000);
    expect(uploaded).toEqual(["slow"]);
    finish();
    await writer.settle();
    await vi.advanceTimersByTimeAsync(29999);
    expect(uploaded).toEqual(["slow"]);
    await vi.advanceTimersByTimeAsync(1);
    await writer.settle();
    expect(uploaded).toEqual(["slow", "latest"]);
  } finally { writer.dispose(); vi.useRealTimers(); }
});

it("retains force when a newer edit replaces the pending restored document", async () => {
  let finish!: () => void;
  const uploaded: string[] = [];
  const writer = createThumbnailWriter(async (doc) => {
    uploaded.push(doc.title);
    if (doc.title === "slow") await new Promise<void>((resolve) => { finish = resolve; });
  });
  try {
    writer.request({ ...richDoc(), title: "slow" });
    writer.request({ ...richDoc(), title: "restore" }, true);
    writer.request({ ...richDoc(), title: "latest" });
    finish();
    await writer.settle();
    expect(uploaded).toEqual(["slow", "latest"]);
  } finally { writer.dispose(); }
});

it.each([false, true])("dispose drops pending work and timers (active upload: %s)", async (active) => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  let finish!: () => void;
  const uploaded: string[] = [];
  const writer = createThumbnailWriter(async (doc) => {
    uploaded.push(doc.title);
    if (active) await new Promise<void>((resolve) => { finish = resolve; });
  });
  try {
    writer.request({ ...richDoc(), title: "first" });
    if (!active) await writer.settle();
    writer.request({ ...richDoc(), title: "pending" });
    writer.dispose();
    writer.request({ ...richDoc(), title: "ignored" }, true);
    if (active) finish();
    await writer.settle();
    await vi.advanceTimersByTimeAsync(60000);
    expect(uploaded).toEqual(["first"]);
    expect(vi.getTimerCount()).toBe(0);
  } finally { writer.dispose(); vi.useRealTimers(); }
});

it.each([false, true])("an upload failure does not wedge the queue (synchronous throw: %s)", async (sync) => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const uploaded: string[] = [];
  const writer = createThumbnailWriter((doc) => {
    if (doc.title === "fail") {
      if (sync) throw new Error("failed");
      return Promise.reject(new Error("failed"));
    }
    uploaded.push(doc.title);
    return Promise.resolve();
  });
  try {
    writer.request({ ...richDoc(), title: "fail" });
    writer.request({ ...richDoc(), title: "latest" });
    await writer.settle();
    expect(uploaded).toEqual(["latest"]);
    expect(error).toHaveBeenCalledTimes(1);
  } finally { writer.dispose(); error.mockRestore(); }
});
