import { OrganizationDialog } from "./OrganizationDialog";
import { BulkActionBar } from "./BulkActionBar";
import {
  WorkspaceSelection,
  flattenMapPages,
  readWorkspaceParams,
  writeWorkspaceParams,
} from "./workspaceSelection";
import { useBulkMaps, useOrganization } from "@/lib/queries";
import type { BulkAction } from "@shared/workspace";
import { ImportDialog } from "./ImportDialog";
import { useState, type ReactNode } from "react";
import {
  ArrowUpDown,
  LayoutGrid,
  List,
  Menu,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ToastProvider";
import {
  ApiError,
  type MapFilter,
  type MapSort,
  type MapSummary,
} from "@/lib/api";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { useClickOutside } from "@/lib/useClickOutside";
import {
  useCreateMap,
  useDuplicateMap,
  useMaps,
  usePurgeMap,
  useRestoreMap,
  useTrashMap,
  useUpdateMap,
} from "@/lib/queries";
import { cn } from "@/lib/utils";
import { CreateMenu } from "./CreateMenu";
import { MapCard } from "./MapCard";
import { Sidebar } from "./Sidebar";
import { TemplateGallery } from "./TemplateGallery";

type ViewMode = "maps" | "templates" | "soon";

interface ViewConfig {
  title: string;
  description: string;
  mode: ViewMode;
  filter?: MapFilter;
  create?: boolean;
  searchable?: boolean;
  sortable?: boolean;
}

const VIEWS: Record<string, ViewConfig> = {
  "/": {
    title: "Recents",
    description: "Pick up right where you left off.",
    mode: "maps",
    filter: "recent",
    create: true,
    searchable: true,
    sortable: true,
  },
  "/ai": {
    title: "Oxymind AI",
    description: "Turn a prompt into a structured mind map.",
    mode: "soon",
  },
  "/maps": {
    title: "All Maps",
    description: "Every map in this workspace.",
    mode: "maps",
    filter: "all",
    create: true,
    searchable: true,
    sortable: true,
  },
  "/starred": {
    title: "Starred",
    description: "Your favourite maps, always within reach.",
    mode: "maps",
    filter: "starred",
    create: true,
    searchable: true,
    sortable: true,
  },
  "/shared": {
    title: "Shared",
    description: "Maps you have shared with others.",
    mode: "maps",
    filter: "shared",
    create: true,
    searchable: true,
    sortable: true,
  },
  "/templates": {
    title: "Templates",
    description: "Start faster with a ready-made structure.",
    mode: "templates",
  },
  "/trash": {
    title: "Trash",
    description: "Deleted maps stay here before they are purged.",
    mode: "maps",
    filter: "trash",
    searchable: true,
    sortable: true,
  },
};

const SORT_OPTIONS: { id: MapSort; label: string }[] = [
  { id: "recent", label: "Last opened" },
  { id: "title", label: "Title A–Z" },
  { id: "created", label: "Date created" },
];

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Search;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="animate-oxy-fade rounded-2xl border border-dashed border-dash-border bg-dash-panel/40 px-6 py-14">
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-dash-border bg-dash-card/80 text-brand">
          <Icon className="size-6" />
        </span>
        <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-dash-muted">
          {description}
        </p>
        {action ? <div className="mt-6">{action}</div> : null}
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  const [importOpen, setImportOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const view = VIEWS[pathname] ?? VIEWS["/"]!;

  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [params, setParams] = useSearchParams();
  const { q: search, sort, folderId, tagIds } = readWorkspaceParams(params);
  const changeParams = (
    patch: Partial<ReturnType<typeof readWorkspaceParams>>,
  ) =>
    setParams(
      writeWorkspaceParams(params, {
        ...readWorkspaceParams(params),
        ...patch,
      }),
      { replace: true },
    );
  const setSearch = (q: string) => changeParams({ q });
  const setSort = (sort: MapSort) => changeParams({ sort });
  const [organizationOpen, setOrganizationOpen] = useState(false);
  const [organizeTarget, setOrganizeTarget] = useState<MapSummary | null>(null);
  const [selection] = useState(() => new WorkspaceSelection());
  const [, renderSelection] = useState(0);
  const refreshSelection = () => renderSelection((n) => n + 1);
  const folders = useOrganization("folders"),
    tags = useOrganization("tags");
  const bulk = useBulkMaps();
  const [sortOpen, setSortOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const { show: showToast } = useToast();
  const [renameTarget, setRenameTarget] = useState<MapSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<MapSummary | null>(null);

  const sortRef = useClickOutside<HTMLDivElement>(
    () => setSortOpen(false),
    sortOpen,
  );

  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  selection.resetFor(
    JSON.stringify([pathname, search, debouncedSearch, sort, folderId, tagIds]),
  );
  const mapsQuery = useMaps(
    {
      filter: view.filter ?? "all",
      q: debouncedSearch,
      sort,
      folderId,
      tagIds,
    },
    view.mode === "maps" && debouncedSearch === search.trim(),
  );

  const createMap = useCreateMap();
  const updateMap = useUpdateMap();
  const duplicateMap = useDuplicateMap();
  const trashMap = useTrashMap();
  const restoreMap = useRestoreMap();
  const purgeMap = usePurgeMap();

  const maps = flattenMapPages(mapsQuery.data?.pages);
  // Reconcile during render so every handler sees the same IDs as the cards.
  // Loading/error data may be incomplete or retained from the last good result.
  if (mapsQuery.isSuccess && !mapsQuery.isFetching) {
    const visibleIds = new Set(maps.map((map) => map.id));
    for (const id of selection.selected) {
      if (!visibleIds.has(id)) selection.selected.delete(id);
    }
  }
  const selectionBusy =
    bulk.isPending ||
    updateMap.isPending ||
    trashMap.isPending ||
    restoreMap.isPending ||
    purgeMap.isPending ||
    mapsQuery.isFetching ||
    debouncedSearch !== search.trim();
  const removeSelected = (ids: string[]) => {
    for (const id of ids) selection.selected.delete(id);
    refreshSelection();
  };
  const applyBulk = (action: BulkAction, ids = [...selection.selected]) => {
    if (selectionBusy || !ids.length) return;
    bulk.mutate(
      { ids, action },
      {
        onSuccess: () => {
          removeSelected(ids);
          setOrganizeTarget(null);
        },
        onError: reportError,
      },
    );
  };
  const reportError = (error: unknown) =>
    showToast(errorMessage(error), "error");

  const handleCreate = (templateId: string) => {
    createMap.mutate(
      { templateId },
      {
        onSuccess: ({ map }) => navigate(`/map/${map.id}`),
        onError: reportError,
      },
    );
  };

  const handleRename = () => {
    if (!renameTarget) return;
    const title = renameValue.trim();
    if (!title) {
      setRenameError("Title cannot be empty");
      return;
    }

    setRenameError(null);
    updateMap.mutate(
      { id: renameTarget.id, title, baseVersion: renameTarget.version },
      {
        onSuccess: () => {
          removeSelected([renameTarget.id]);
          setRenameTarget(null);
        },
        onError: (error) => setRenameError(errorMessage(error)),
      },
    );
  };

  const openRename = (map: MapSummary) => {
    setRenameTarget(map);
    setRenameValue(map.title);
    setRenameError(null);
  };

  const emptyAction =
    view.filter === "trash" ? undefined : (
      <Button
        disabled={createMap.isPending}
        onClick={() => handleCreate("blank")}
      >
        Create a map
      </Button>
    );

  return (
    <div className="flex h-screen overflow-hidden bg-dash-bg text-dash-text">
      {importOpen ? (
        <ImportDialog onClose={() => setImportOpen(false)} />
      ) : null}
      <div className="hidden md:flex">
        <Sidebar onManageOrganization={() => setOrganizationOpen(true)} />
      </div>

      {mobileNav ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileNav(false)}
          />
          <div className="relative z-10 h-full">
            <Sidebar
              onNavigate={() => setMobileNav(false)}
              onManageOrganization={() => {
                setMobileNav(false);
                setOrganizationOpen(true);
              }}
            />
          </div>
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-dash-border px-4 md:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileNav(true)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-dash-muted hover:bg-white/[0.06] hover:text-dash-text md:hidden"
            >
              <Menu className="size-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold tracking-tight">
                {view.title}
              </h1>
              <p className="truncate text-[12px] text-dash-muted">
                {view.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {view.searchable ? (
              <label className="relative hidden sm:block">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-dash-muted" />
                <input
                  type="search"
                  aria-label="Search files"
                  placeholder="Search file"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-9 w-[180px] rounded-lg border border-dash-border bg-dash-card/70 pr-3 pl-9 text-[13px] text-dash-text placeholder:text-dash-muted/80 outline-none transition-colors focus:border-brand/60 focus:ring-2 focus:ring-brand/20 lg:w-[240px]"
                />
              </label>
            ) : null}

            {view.create ? (
              <CreateMenu
                onImport={() => setImportOpen(true)}
                onCreate={handleCreate}
                pending={createMap.isPending}
              />
            ) : null}

            {view.mode === "maps" ? (
              <>
                <div className="hidden items-center rounded-lg border border-dash-border bg-dash-card/50 p-0.5 sm:flex">
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={layout === "grid"}
                    onClick={() => setLayout("grid")}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-md text-dash-muted transition-colors outline-none hover:text-dash-text focus-visible:ring-2 focus-visible:ring-brand/50",
                      layout === "grid" && "bg-white/[0.08] text-dash-text",
                    )}
                  >
                    <LayoutGrid className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={layout === "list"}
                    onClick={() => setLayout("list")}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-md text-dash-muted transition-colors outline-none hover:text-dash-text focus-visible:ring-2 focus-visible:ring-brand/50",
                      layout === "list" && "bg-white/[0.08] text-dash-text",
                    )}
                  >
                    <List className="size-4" />
                  </button>
                </div>

                <div ref={sortRef} className="relative hidden sm:block">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Sort maps"
                    aria-expanded={sortOpen}
                    onClick={() => setSortOpen((value) => !value)}
                  >
                    <ArrowUpDown className="size-4" />
                  </Button>
                  {sortOpen ? (
                    <div className="absolute right-0 top-full z-30 mt-1 w-40 rounded-xl border border-dash-border bg-dash-card p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
                      {SORT_OPTIONS.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setSort(option.id);
                            setSortOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] text-dash-muted transition-colors hover:bg-white/[0.06] hover:text-dash-text",
                            sort === option.id && "text-dash-text",
                          )}
                        >
                          {option.label}
                          {sort === option.id ? (
                            <span className="size-1.5 rounded-full bg-brand" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-8 sm:py-7">
            {view.mode === "maps" ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setOrganizationOpen(true)}
                  >
                    Manage folders and tags
                  </Button>
                  <label>
                    Folder{" "}
                    <select
                      aria-label="Filter folder"
                      value={folderId ?? ""}
                      onChange={(e) =>
                        changeParams({ folderId: e.target.value || undefined })
                      }
                      className="max-w-48 rounded bg-dash-card p-2"
                    >
                      <option value="">All folders</option>
                      <option value="unfiled">Unfiled</option>
                      {folderId &&
                      folderId !== "unfiled" &&
                      !folders.data?.some((f) => f.id === folderId) ? (
                        <option value={folderId}>Unavailable folder</option>
                      ) : null}
                      {folders.data?.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className="flex flex-wrap gap-2">
                    <legend>Tags (match all)</legend>
                    {tags.data?.map((tag) => (
                      <label key={tag.id} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={tagIds.includes(tag.id)}
                          disabled={
                            !tagIds.includes(tag.id) && tagIds.length >= 10
                          }
                          onChange={(e) =>
                            changeParams({
                              tagIds: e.target.checked
                                ? [...tagIds, tag.id]
                                : tagIds.filter((id) => id !== tag.id),
                            })
                          }
                        />
                        {tag.name}
                      </label>
                    ))}
                  </fieldset>
                  {folderId || tagIds.length || search ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        changeParams({ folderId: undefined, tagIds: [], q: "" })
                      }
                    >
                      Clear filters
                    </Button>
                  ) : null}
                  <label className="w-full sm:hidden">
                    Search maps
                    <input
                      type="search"
                      aria-label="Search maps"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="mt-1 w-full rounded border border-dash-border bg-dash-card p-2"
                    />
                  </label>
                  <label className="sm:hidden">
                    Sort{" "}
                    <select
                      aria-label="Sort maps"
                      value={sort}
                      onChange={(e) => setSort(e.target.value as MapSort)}
                      className="rounded bg-dash-card p-2"
                    >
                      {SORT_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!maps.length || selectionBusy}
                    onClick={() => {
                      selection.selectLoaded(maps.map((m) => m.id));
                      refreshSelection();
                    }}
                  >
                    Select loaded (up to 50)
                  </Button>
                </div>
                {folders.isError || tags.isError ? (
                  <p role="alert">
                    Could not load folders or tags.{" "}
                    <Button
                      variant="outline"
                      onClick={() => {
                        void folders.refetch();
                        void tags.refetch();
                      }}
                    >
                      Retry
                    </Button>
                  </p>
                ) : null}
                {selection.selected.size ? (
                  <BulkActionBar
                    count={selection.selected.size}
                    trash={view.filter === "trash"}
                    pending={selectionBusy}
                    folders={folders.data ?? []}
                    tags={tags.data ?? []}
                    onAction={(action) => applyBulk(action)}
                    onClear={() => {
                      selection.clear();
                      refreshSelection();
                    }}
                  />
                ) : null}
              </>
            ) : null}
            {view.mode === "templates" ? (
              <TemplateGallery
                onUse={handleCreate}
                pending={createMap.isPending}
              />
            ) : view.mode === "soon" ? (
              <div className="animate-oxy-fade rounded-2xl border border-dashed border-dash-border bg-dash-panel/40 px-6 py-16">
                <div className="mx-auto flex max-w-md flex-col items-center text-center">
                  <span className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-dash-border bg-dash-card/80 text-brand">
                    <Sparkles className="size-6" />
                  </span>
                  <h2 className="text-[17px] font-semibold tracking-tight">
                    Oxymind AI is on the way
                  </h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-dash-muted">
                    Soon you will be able to turn a prompt into a structured
                    map. For now, start from a template or a blank canvas.
                  </p>
                  <Button className="mt-6" onClick={() => navigate("/")}>
                    Back to Recents
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-[12px] font-semibold tracking-[0.12em] text-dash-muted uppercase">
                    Maps
                  </h2>
                  <span className="text-[12px] text-dash-muted">
                    {mapsQuery.isLoading
                      ? "Loading…"
                      : `${maps.length} ${maps.length === 1 ? "map" : "maps"} loaded`}
                  </span>
                </div>

                {mapsQuery.isLoading ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {Array.from({ length: 6 }).map((_, index) => (
                      <div
                        key={index}
                        className="animate-pulse rounded-xl border border-dash-border bg-dash-card/40 p-2.5"
                      >
                        <div className="aspect-[16/9] rounded-lg bg-white/[0.05]" />
                        <div className="mt-3 h-3 w-2/3 rounded bg-white/[0.06]" />
                        <div className="mt-2 h-2.5 w-1/3 rounded bg-white/[0.04]" />
                      </div>
                    ))}
                  </div>
                ) : mapsQuery.isError && !maps.length ? (
                  <EmptyState
                    icon={Trash2}
                    title="Could not load your maps"
                    description={errorMessage(mapsQuery.error)}
                    action={
                      <Button
                        variant="outline"
                        onClick={() => void mapsQuery.refetch()}
                      >
                        Retry
                      </Button>
                    }
                  />
                ) : maps.length === 0 ? (
                  folderId || tagIds.length ? (
                    <EmptyState
                      icon={Search}
                      title="No maps match these filters"
                      description="Change the folder or tags, or clear filters."
                      action={
                        <Button
                          variant="outline"
                          onClick={() =>
                            changeParams({
                              folderId: undefined,
                              tagIds: [],
                              q: "",
                            })
                          }
                        >
                          Clear filters
                        </Button>
                      }
                    />
                  ) : debouncedSearch ? (
                    <EmptyState
                      icon={Search}
                      title={`No maps match “${debouncedSearch}”`}
                      description="Try a different search term or clear the search."
                      action={
                        <Button variant="outline" onClick={() => setSearch("")}>
                          Clear search
                        </Button>
                      }
                    />
                  ) : view.filter === "trash" ? (
                    <EmptyState
                      icon={Trash2}
                      title="Trash is empty"
                      description="Maps you move to trash will show up here before they are permanently deleted."
                    />
                  ) : view.filter === "starred" ? (
                    <EmptyState
                      icon={Sparkles}
                      title="No starred maps yet"
                      description="Star a map from its menu to keep it close at hand."
                    />
                  ) : view.filter === "shared" ? (
                    <EmptyState
                      icon={Sparkles}
                      title="Nothing shared yet"
                      description="Share links will appear here once sharing is enabled."
                    />
                  ) : (
                    <EmptyState
                      icon={Sparkles}
                      title="Your canvas is ready"
                      description="Capture ideas, structure projects, and keep everything in one map."
                      action={emptyAction}
                    />
                  )
                ) : (
                  <div
                    className={cn(
                      "animate-oxy-fade",
                      layout === "grid"
                        ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
                        : "flex flex-col gap-2",
                    )}
                  >
                    {maps.map((map) => (
                      <MapCard
                        key={map.id}
                        map={map}
                        selected={selection.selected.has(map.id)}
                        selectionDisabled={
                          selectionBusy ||
                          (!selection.selected.has(map.id) &&
                            selection.selected.size >= 50)
                        }
                        onToggleSelection={() => {
                          selection.toggle(map.id);
                          refreshSelection();
                        }}
                        onOrganize={() => setOrganizeTarget(map)}
                        view={layout}
                        mode={view.filter === "trash" ? "trash" : "active"}
                        onOpen={() => navigate(`/map/${map.id}`)}
                        onRename={() => openRename(map)}
                        onDuplicate={() =>
                          duplicateMap.mutate(map.id, {
                            onError: reportError,
                          })
                        }
                        onStar={() =>
                          updateMap.mutate(
                            { id: map.id, starred: !map.starred },
                            {
                              onSuccess: () => removeSelected([map.id]),
                              onError: reportError,
                            },
                          )
                        }
                        onTrash={() =>
                          trashMap.mutate(map.id, {
                            onSuccess: () => removeSelected([map.id]),
                            onError: reportError,
                          })
                        }
                        onRestore={() =>
                          restoreMap.mutate(map.id, {
                            onSuccess: () => removeSelected([map.id]),
                            onError: reportError,
                          })
                        }
                        onPurge={() => setPurgeTarget(map)}
                      />
                    ))}
                  </div>
                )}
                {mapsQuery.isRefetchError &&
                maps.length > 0 &&
                !mapsQuery.isFetchNextPageError ? (
                  <p role="alert" className="mt-3">
                    Could not refresh maps.{" "}
                    <Button
                      variant="outline"
                      onClick={() => void mapsQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </p>
                ) : null}
                {mapsQuery.hasNextPage ? (
                  <div className="mt-5 flex flex-col items-center gap-2">
                    <Button
                      variant="outline"
                      disabled={mapsQuery.isFetchingNextPage || bulk.isPending}
                      onClick={() => void mapsQuery.fetchNextPage()}
                    >
                      {mapsQuery.isFetchingNextPage ? "Loading…" : "Load more"}
                    </Button>
                    {mapsQuery.isFetchNextPageError ? (
                      <p role="alert">
                        Could not load more maps. Try Load more again.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </main>

      {organizationOpen ? (
        <OrganizationDialog onClose={() => setOrganizationOpen(false)} />
      ) : null}
      {organizeTarget ? (
        <Modal
          open
          title={`Organize ${organizeTarget.title}`}
          onClose={() => {
            if (!bulk.isPending) setOrganizeTarget(null);
          }}
        >
          <BulkActionBar
            count={1}
            trash={false}
            pending={selectionBusy}
            folders={folders.data ?? []}
            tags={tags.data ?? []}
            onClear={() => setOrganizeTarget(null)}
            onAction={(action) => applyBulk(action, [organizeTarget.id])}
          />
        </Modal>
      ) : null}
      <Modal
        open={renameTarget !== null}
        title="Rename map"
        description="Give this map a clearer name for your workspace."
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleRename}
              disabled={updateMap.isPending}
            >
              {updateMap.isPending ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-dash-muted">
            Title
          </span>
          <input
            autoFocus
            value={renameValue}
            maxLength={200}
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") handleRename();
            }}
            className="h-10 w-full rounded-lg border border-dash-border bg-dash-bg/60 px-3 text-[13px] text-dash-text outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
          />
        </label>
        {renameError ? (
          <p className="mt-2 text-[12px] text-red-300">{renameError}</p>
        ) : null}
      </Modal>

      <Modal
        open={purgeTarget !== null}
        title="Delete forever?"
        description={`“${purgeTarget?.title ?? ""}” will be permanently removed. This cannot be undone.`}
        onClose={() => setPurgeTarget(null)}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPurgeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-red-500 hover:bg-red-600"
              disabled={purgeMap.isPending}
              onClick={() => {
                if (!purgeTarget) return;
                purgeMap.mutate(purgeTarget.id, {
                  onSuccess: () => {
                    removeSelected([purgeTarget.id]);
                    setPurgeTarget(null);
                  },
                  onError: (error) => {
                    setPurgeTarget(null);
                    reportError(error);
                  },
                });
              }}
            >
              Delete forever
            </Button>
          </>
        }
      />
    </div>
  );
}
