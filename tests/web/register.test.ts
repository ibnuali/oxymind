import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import RegisterPage from "../../src/features/auth/RegisterPage";
import { queryKeys } from "../../src/lib/queries";

async function renderRegistration(configFails: boolean): Promise<string> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } },
  });
  client.setQueryData(queryKeys.me, null);
  await client.prefetchQuery({
    queryKey: queryKeys.authConfig,
    queryFn: async () => {
      if (configFails) throw new Error("Network unavailable");
      return { turnstileSiteKey: null };
    },
  });
  try {
    return renderToStaticMarkup(
      createElement(QueryClientProvider, { client },
        createElement(MemoryRouter, null, createElement(RegisterPage))),
    );
  } finally {
    client.clear();
  }
}

describe("registration configuration", () => {
  it("blocks submission and offers retry after configuration fails", async () => {
    const html = await renderRegistration(true);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Retry");
  });

  it("allows submission once configuration confirms captcha is disabled", async () => {
    const html = await renderRegistration(false);
    expect(html).not.toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).not.toContain('role="alert"');
  });
});
