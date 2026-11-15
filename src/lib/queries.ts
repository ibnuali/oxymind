import { draftRepository } from "@/features/editor/persist/draftRepository";
import { logoutDrafts } from "@/features/editor/persist/accountWriters";
import type { Doc } from "@shared/doc";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  ApiError,
  api,
  type MapDetail,
  type MapFilter,
  type MapSort,
  type MapSummary,
  type MapUpdateInput,
} from "./api";

export const queryKeys = {
  authConfig: ["auth-config"] as const,
  me: ["me"] as const,
  maps: (filter: MapFilter, query: string, sort: MapSort) =>
    ["maps", filter, query, sort] as const,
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

export function useMaps(
  filter: MapFilter,
  query: string,
  sort: MapSort,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.maps(filter, query, sort),
    queryFn: async () => {
      const result = await api.maps.list({ filter, q: query, sort });
      return result.maps;
    },
    enabled,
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
      client.setQueriesData<MapSummary[]>({ queryKey: ["maps"] }, (maps) =>
        maps?.map((map) =>
          map.id === variables.id && result.version >= map.version
            ? {
                ...map,
                title: result.title,
                starred: result.starred,
                version: result.version,
                updatedAt: result.updatedAt,
              }
            : map,
        ),
      );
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
    onSuccess: () => invalidateMapLists(client),
  });
}

export function usePurgeMap() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.maps.purge(id),
    onSuccess: () => invalidateMapLists(client),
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
