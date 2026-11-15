// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OrganizationDialog } from "@/features/workspace/OrganizationDialog";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});
function mount(child: React.ReactNode) {
  return render(h(QueryClientProvider, { client }, child));
}

describe("mounted organization dialog delayed completion", () => {
  it.each(["create", "rename", "delete"])(
    "locks form identity during pending %s and unlocks after success",
    async (operation) => {
      const response = deferred<Response>();
      vi.stubGlobal("confirm", () => true);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (init?.method && init.method !== "GET") return response.promise;
          return url === "/api/folders"
            ? json({ folders: [{ id: "f", name: "Existing folder" }] })
            : json({ tags: [] });
        }),
      );
      mount(h(OrganizationDialog, { onClose: vi.fn() }));
      await screen.findByText("Existing folder");
      if (operation !== "create")
        await userEvent.click(screen.getByRole("button", { name: "Rename" }));
      const input = screen.getByRole("textbox", {
        name: "Name",
      }) as HTMLInputElement;
      if (operation !== "delete") {
        await userEvent.clear(input);
        await userEvent.type(input, "Pending folder");
      }
      await userEvent.click(
        screen.getByRole("button", {
          name:
            operation === "create"
              ? "Create"
              : operation === "rename"
                ? "Save"
                : "Delete",
        }),
      );
      await waitFor(() => expect(input.disabled).toBe(true));
      for (const name of [
        "Folders",
        "Tags",
        "Rename",
        "Delete",
        "Done",
        ...(operation !== "create" ? ["Cancel rename"] : []),
      ]) {
        expect(
          (screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
        ).toBe(true);
      }
      await userEvent.click(screen.getByRole("button", { name: "Tags" }));
      expect(input.value).toBe(
        operation === "delete" ? "Existing folder" : "Pending folder",
      );
      response.resolve(
        operation === "delete"
          ? new Response(null, { status: 204 })
          : json({ folder: { id: "f", name: "Pending folder" } }),
      );
      await waitFor(() => expect(input.disabled).toBe(false));
      await userEvent.click(screen.getByRole("button", { name: "Tags" }));
      await userEvent.type(input, "New tag draft");
      expect(input.value).toBe("New tag draft");
    },
  );

  it("retains rename input and permits retry after a delayed failure", async () => {
    const response = deferred<Response>();
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "PATCH") {
          attempts++;
          return attempts === 1
            ? response.promise
            : json({ folder: { id: "f", name: "Retry folder" } });
        }
        return url === "/api/folders"
          ? json({ folders: [{ id: "f", name: "Existing folder" }] })
          : json({ tags: [] });
      }),
    );
    mount(h(OrganizationDialog, { onClose: vi.fn() }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Rename" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Name",
    }) as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.type(input, "Retry folder");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    response.resolve(json({ error: { message: "Duplicate name" } }, 409));
    await screen.findByText("Duplicate name");
    expect(input.value).toBe("Retry folder");
    expect(input.disabled).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(input.value).toBe(""));
    expect(attempts).toBe(2);
  });
});
