import { useEffect } from "react";
import type { MapListInput, BulkInput } from "@shared/workspace";
import { draftRepository } from "@/features/editor/persist/draftRepository";
import { logoutDrafts } from "@/features/editor/persist/accountWriters";
import type { Doc } from "@shared/doc";
import {
  useMutation,
  useInfiniteQuery,
  infiniteQueryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiError, api, type MapDetail, type MapUpdateInput } from "./api";

export const queryKeys = {
  authConfig: ["auth-config"] as const,
  me: ["me"] as const,
  maps: (input: MapListInput) =>
    [
      "maps",
      input.filter,
      (input.q ?? "").trim(),
      input.sort,
      input.folderId ?? null,
      [...new Set(input.tagIds ?? [])].sort(),
      input.limit ?? 50,
    ] as const,
  map: (id: string) => ["map", id] as const,
};

function invalidateMapLists(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ["maps"] });
}

export function useAuthConfig() {
  return useQuery({
    queryKey: queryKeys.authConfig,
    queryFn: () => api.auth.config(),
    staleTime: Infinity,
    retry: false,
  });
}

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return (await api.auth.me()).user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },
    retry: false,
    staleTime: 30_000,
  });
}

export function mapsQueryOptions(input: MapListInput) {
  return infiniteQueryOptions({
    queryKey: queryKeys.maps(input),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.maps.list({ ...input, cursor: pageParam }),
    getNextPageParam: (last: import("@shared/workspace").MapPage) =>
      last.nextCursor ?? undefined,
  });
}
export function resetWorkspacePagination(
  client: QueryClient,
  key: ReturnType<typeof queryKeys.maps>,
) {
  client.removeQueries({ queryKey: key, exact: true });
}
export function useMaps(input: MapListInput, enabled = true) {
  const client = useQueryClient(),
    options = mapsQueryOptions(input);
  const identity = JSON.stringify(options.queryKey);
  const query = useInfiniteQuery({ ...options, enabled });
  // Leaving a filter starts its next visit at page one instead of reusing an old cursor chain.
  useEffect(
    () => () => resetWorkspacePagination(client, options.queryKey),
    [client, identity],
  );
  return query;
}
export async function invalidateWorkspace(
  client: QueryClient,
  ids: string[] = [],
) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["maps"] }),
    ...ids.map((id) =>
      client.invalidateQueries({ queryKey: queryKeys.map(id) }),
    ),
  ]);
}
export function bulkMutationOptions(client: QueryClient) {
  return {
    mutationFn: (input: BulkInput) => api.maps.bulk(input),
    onSuccess: (_result: unknown, input: BulkInput) =>
      invalidateWorkspace(client, input.ids),
  };
}
export function useBulkMaps() {
  return useMutation(bulkMutationOptions(useQueryClient()));
}
export function useOrganization(kind: "folders" | "tags") {
  return useQuery({
    queryKey: [kind],
    queryFn: async () => (await api[kind].list())[kind],
  });
}
export function useOrganizationMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      kind: "folders" | "tags";
      type: "create" | "rename" | "delete";
      id?: string;
      name?: string;
    }) =>
      input.type === "delete"
        ? api[input.kind].delete(input.id!)
        : input.type === "rename"
          ? api[input.kind].rename(input.id!, input.name!)
          : api[input.kind].create(input.name!),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["folders"] }),
        client.invalidateQueries({ queryKey: ["tags"] }),
        client.invalidateQueries({ queryKey: ["map"] }),
        invalidateWorkspace(client),
      ]);
    },
  });
}

export function useMap(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.map(id ?? ""),
    queryFn: async () => {
      if (!id) throw new Error("Map id is required");
      return (await api.maps.get(id)).map;
    },
    enabled: Boolean(id),
    retry: false,
  });
}

export function useCreateMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (input: { templateId?: string; title?: string }) =>
      api.maps.create(input),
    onSuccess: ({ map }) => {
      client.setQueryData(queryKeys.map(map.id), map);
      invalidateMapLists(client);
    },
  });
}

export function applyMapUpdate(
  map: MapDetail,
  result: {
    title: string;
    starred: boolean;
    version: number;
    updatedAt: number;
  },
  input: MapUpdateInput,
): MapDetail | undefined {
  if (result.version < map.version) return map;
  if (
    input.doc === undefined &&
    input.title !== undefined &&
    map.version !== input.baseVersion
  )
    return undefined;
  if (
    input.doc === undefined &&
    input.title === undefined &&
    result.version > map.version
  )
    return { ...map, starred: result.starred };
  const doc =
    input.doc ??
    (input.title === undefined
      ? map.doc
      : {
          ...map.doc,
          title: result.title,
          sheets: map.doc.sheets.map((sheet, index) => ({
            ...sheet,
            title: index === 0 ? result.title : sheet.title,
          })),
        });
  return { ...map, ...result, doc };
}

export function useUpdateMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & MapUpdateInput) =>
      api.maps.update(id, input),
    onSuccess: (result, variables) => {
      const cached = client.getQueryData<MapDetail>(
        queryKeys.map(variables.id),
      );
      if (cached) {
        const next = applyMapUpdate(cached, result, variables);
        if (next) client.setQueryData(queryKeys.map(variables.id), next);
        else client.removeQueries({ queryKey: queryKeys.map(variables.id) });
      }
      void client.invalidateQueries({ queryKey: queryKeys.map(variables.id) });

      invalidateMapLists(client);
    },
  });
}

export function useDuplicateMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.maps.duplicate(id),
    onSuccess: ({ map }) => {
      invalidateMapLists(client);
      void client.invalidateQueries({ queryKey: queryKeys.map(map.id) });
    },
  });
}

export function useTrashMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.maps.trash(id),
    onSuccess: (_result, id) => {
      client.removeQueries({ queryKey: queryKeys.map(id) });
      invalidateMapLists(client);
    },
  });
}

export function useRestoreMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.maps.restore(id),
    onSuccess: (_result, id) => invalidateWorkspace(client, [id]),
  });
}

export function usePurgeMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.maps.purge(id),
    onSuccess: (_result, id) => invalidateWorkspace(client, [id]),
  });
}

export function useLogin() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (input: Parameters<typeof api.auth.login>[0]) => {
      const result = await api.auth.login(input);
      await draftRepository.activateUser(result.user.id).catch(() => {});
      return result;
    },
    onSuccess: ({ user }) => {
      client.removeQueries({ queryKey: ["map"] });
      client.removeQueries({ queryKey: ["maps"] });
      client.removeQueries({ queryKey: ["folders"] });
      client.removeQueries({ queryKey: ["tags"] });
      client.setQueryData(queryKeys.me, user);
      invalidateMapLists(client);
    },
  });
}

export function useRegister() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: api.auth.register,
    onSuccess: ({ user }) => {
      client.removeQueries({ queryKey: ["map"] });
      client.removeQueries({ queryKey: ["maps"] });
      client.removeQueries({ queryKey: ["folders"] });
      client.removeQueries({ queryKey: ["tags"] });
      client.setQueryData(queryKeys.me, user);
      invalidateMapLists(client);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const user = client.getQueryData<import("./api").User | null>(
        queryKeys.me,
      );
      if (
        user &&
        !(await logoutDrafts(user.id, (message) => window.confirm(message)))
      )
        return false;
      await api.auth.logout();
      return true;
    },
    onSuccess: (loggedOut) => {
      if (!loggedOut) return;
      client.setQueryData(queryKeys.me, null);
      client.removeQueries({ queryKey: ["maps"] });
      client.removeQueries({ queryKey: ["folders"] });
      client.removeQueries({ queryKey: ["tags"] });
      client.removeQueries({ queryKey: ["map"] });
    },
  });
}

export function useImportMap() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { doc: Doc }) => api.maps.import(input),
    retry: false,
    onSuccess: ({ map }) => {
      client.setQueryData(queryKeys.map(map.id), map);
      invalidateMapLists(client);
    },
  });
}
