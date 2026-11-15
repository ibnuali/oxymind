import type { ImportWarning } from "@shared/import";
import type { Doc } from "@shared/doc";

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: number;
}

export type { MapSummary, MapFilter, MapSort } from "@shared/workspace";
import type {
  MapSummary,
  MapListInput,
  MapPage,
  BulkInput,
  Folder,
  Tag,
} from "@shared/workspace";

export interface VersionSummary {
  id: string;
  sourceVersion: number;
  title: string;
  createdAt: number;
  reason: string;
}

export interface MapDetail extends MapSummary {
  doc: Doc;
  shareToken: string | null;
}

export interface SharedMap {
  id: string;
  title: string;
  updatedAt: number;
  doc: Doc;
}

export interface MapUpdateInput {
  title?: string;
  doc?: Doc;
  starred?: boolean;
  baseVersion?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly version: number | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    version?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.version = version;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(typeof options.body === "string"
        ? { "content-type": "application/json" }
        : {}),
      ...options.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string; details?: unknown };
    version?: number;
  } | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? "REQUEST_FAILED",
      data?.error?.message ?? "Request failed",
      data?.error?.details,
      data?.version,
    );
  }

  return data as T;
}

function metadataApi<T>(kind: "folders" | "tags") {
  return {
    list: () => request<Record<typeof kind, T[]>>(`/api/${kind}`),
    create: (name: string) =>
      request<unknown>(`/api/${kind}`, {
        method: "POST",
        body: JSON.stringify({ name }),
      }),
    rename: (id: string, name: string) =>
      request<unknown>(`/api/${kind}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),
    delete: (id: string) =>
      request<void>(`/api/${kind}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
  };
}
export const api = {
  ai: {
    status: () => request<import("@shared/ai").AiStatus>("/api/ai/status"),
    propose: (input: import("@shared/ai").AiRequest, signal?: AbortSignal) =>
      request<import("@shared/ai").AiResult>("/api/ai/proposals", {method: "POST", body: JSON.stringify(input), signal}),
  },
  folders: metadataApi<Folder>("folders"),
  tags: metadataApi<Tag>("tags"),
  auth: {
    config: () =>
      request<{ turnstileSiteKey: string | null }>("/api/auth/config"),
    me: () => request<{ user: User }>("/api/auth/me"),
    login: (input: {
      email: string;
      password: string;
      turnstileToken?: string;
    }) =>
      request<{ user: User }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    register: (input: {
      name: string;
      email: string;
      password: string;
      turnstileToken?: string;
    }) =>
      request<{ user: User }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  },
  maps: {
    versions: (id: string) =>
      request<{ versions: VersionSummary[] }>(
        `/api/maps/${encodeURIComponent(id)}/versions`,
      ),
    version: (id: string, versionId: string) =>
      request<{ version: VersionSummary & { doc: Doc } }>(
        `/api/maps/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}`,
      ),
    restoreVersion: (
      id: string,
      versionId: string,
      input: { baseVersion: number },
    ) =>
      request<{ map: MapDetail }>(
        `/api/maps/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/restore`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    import: (input: { doc: Doc }) =>
      request<{ map: MapDetail; warnings: ImportWarning[] }>(
        "/api/maps/import",
        {
          method: "POST",
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(30_000),
        },
      ),
    bulk: (input: BulkInput) =>
      request<{ updatedIds: string[] }>("/api/maps/bulk", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    list: (input: MapListInput) => {
      const params = new URLSearchParams({
        filter: input.filter,
        sort: input.sort,
      });
      if (input.q) params.set("q", input.q);
      if (input.folderId) params.set("folderId", input.folderId);
      for (const id of input.tagIds ?? []) params.append("tagId", id);
      if (input.cursor) params.set("cursor", input.cursor);
      if (input.limit !== undefined) params.set("limit", String(input.limit));
      return request<MapPage>(`/api/maps?${params.toString()}`);
    },
    get: (id: string) =>
      request<{ map: MapDetail }>(`/api/maps/${encodeURIComponent(id)}`),
    create: (input: { templateId?: string; title?: string }) =>
      request<{ map: MapDetail }>("/api/maps", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (
      id: string,
      input: MapUpdateInput,
      init?: { keepalive?: boolean },
    ) =>
      request<{
        version: number;
        updatedAt: number;
        title: string;
        starred: boolean;
      }>(`/api/maps/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
        keepalive: init?.keepalive,
      }),
    duplicate: (id: string) =>
      request<{ map: MapDetail }>(
        `/api/maps/${encodeURIComponent(id)}/duplicate`,
        { method: "POST" },
      ),
    trash: (id: string) =>
      request<void>(`/api/maps/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    purge: (id: string) =>
      request<void>(`/api/maps/${encodeURIComponent(id)}?purge=1`, {
        method: "DELETE",
      }),
    restore: (id: string) =>
      request<void>(`/api/maps/${encodeURIComponent(id)}/restore`, {
        method: "POST",
      }),
    uploadImage: (id: string, file: File) => {
      const form = new FormData();
      form.append("file", file);

      return request<{
        image: { key: string; mime: string; size: number };
      }>(`/api/maps/${encodeURIComponent(id)}/images`, {
        method: "POST",
        body: form,
      });
    },
    uploadThumbnail: (id: string, png: Blob) =>
      request<{ key: string }>(
        `/api/maps/${encodeURIComponent(id)}/thumbnail`,
        {
          method: "POST",
          body: png,
          headers: { "content-type": "image/png" },
        },
      ),
    share: (id: string) =>
      request<{ token: string; url: string }>(
        `/api/maps/${encodeURIComponent(id)}/share`,
        { method: "POST" },
      ),
    unshare: (id: string) =>
      request<void>(`/api/maps/${encodeURIComponent(id)}/share`, {
        method: "DELETE",
      }),
  },
  share: {
    get: (token: string) =>
      request<{ map: SharedMap }>(`/api/share/${encodeURIComponent(token)}`),
  },
};

export function fileUrl(key: string): string {
  return `/api/files/${key}`;
}
