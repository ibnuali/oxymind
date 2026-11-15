import type { ComponentType } from "react";
import {
  Bell,
  ChevronDown,
  Clock,
  LayoutGrid,
  LayoutTemplate,
  LogOut,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { initials } from "@/lib/format";
import { useLogout, useMe, useOrganization } from "@/lib/queries";
import { useToast } from "@/components/ToastProvider";
import { cn } from "@/lib/utils";

type NavItem = {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
};

const WORKSPACE_NAV: NavItem[] = [
  { to: "/ai", label: "Oxymind AI", icon: Sparkles },
  { to: "/", label: "Recents", icon: Clock, end: true },
];

const LIBRARY_NAV: NavItem[] = [
  { to: "/maps", label: "All Maps", icon: LayoutGrid },
  { to: "/starred", label: "Starred", icon: Star },
  { to: "/shared", label: "Shared", icon: Users },
  { to: "/templates", label: "More Templates", icon: LayoutTemplate },
  { to: "/trash", label: "Trash", icon: Trash2 },
];

function SidebarLink({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const location = useLocation();
  const matchesSearch =
    !item.to.includes("?") ||
    location.search === item.to.slice(item.to.indexOf("?"));

  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-dash-muted transition-colors outline-none",
          "hover:bg-white/[0.05] hover:text-dash-text focus-visible:ring-2 focus-visible:ring-brand/50",
          isActive && matchesSearch && "bg-white/[0.075] text-dash-text",
        )
      }
    >
      <Icon className="size-4 shrink-0" />
      <span className="truncate">{item.label}</span>
    </NavLink>
  );
}

export function Sidebar({
  onNavigate,
  onManageOrganization,
}: {
  onNavigate?: () => void;
  onManageOrganization?: () => void;
}) {
  const folders = useOrganization("folders");
  const { data: user } = useMe();
  const logout = useLogout();
  const { show } = useToast();
  const navigate = useNavigate();
  const name = user?.name ?? "Oxymind";
  const email = user?.email ?? "Personal workspace";

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: (loggedOut) => {
        if (loggedOut) navigate("/login", { replace: true });
      },
      onError: (error) => show(error.message, "error"),
    });
  };

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-dash-border bg-dash-panel">
      <div className="px-4 pt-4 pb-3">
        <button
          type="button"
          className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-strong text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
            <BrandMark className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-dash-text">
              My Works
            </span>
            <span className="block truncate text-[11px] text-dash-muted">
              Personal workspace
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-dash-muted" />
        </button>
      </div>

      <nav className="flex flex-col gap-1 px-2">
        {WORKSPACE_NAV.map((item) => (
          <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="mx-4 my-3 border-t border-dash-border" />

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2">
        {LIBRARY_NAV.map((item) => (
          <SidebarLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
        <div className="my-3 border-t border-dash-border" />
        <button
          type="button"
          className="rounded px-2.5 py-2 text-left text-sm hover:bg-white/5"
          onClick={onManageOrganization}
        >
          Manage folders and tags
        </button>
        <SidebarLink
          item={{
            to: "/maps?folderId=unfiled",
            label: "Unfiled",
            icon: LayoutGrid,
          }}
          onNavigate={onNavigate}
        />
        {folders.data?.map((folder) => (
          <SidebarLink
            key={folder.id}
            item={{
              to: `/maps?folderId=${encodeURIComponent(folder.id)}`,
              label: folder.name,
              icon: LayoutGrid,
            }}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <div className="border-t border-dash-border p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f5a623] to-[#e0643a] text-[11px] font-semibold text-white">
            {initials(name)}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[12px] font-semibold text-dash-text">
              {name}
            </span>
            <span className="block truncate text-[11px] text-dash-muted">
              {email}
            </span>
          </span>
          <button
            type="button"
            aria-label="Notifications"
            className="flex size-8 items-center justify-center rounded-lg text-dash-muted transition-colors outline-none hover:bg-white/[0.06] hover:text-dash-text focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <Bell className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            disabled={logout.isPending}
            onClick={handleLogout}
            className="flex size-8 items-center justify-center rounded-lg text-dash-muted transition-colors outline-none hover:bg-white/[0.06] hover:text-dash-text focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
