import React, { useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  FolderSearch,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Satellite,
  Search,
  Settings,
  ShieldAlert,
  Ship,
  User,
  Waves,
  X,
} from "lucide-react";
import { AppLogo } from "../components/AppLogo";
import { SampleDataBadge } from "../components/SampleDataBanner";
import { useApiQuery } from "../hooks/useApiQuery";
import { apiClient } from "../services/api";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "Coastal Monitoring", to: "/coastal-monitoring", icon: Compass },
  { label: "Satellite Intelligence", to: "/satellite", icon: Satellite },
  { label: "SAR–AIS Correlation", to: "/ais-correlation", icon: GitCompareArrows },
  { label: "Anomaly Detection", to: "/anomalies", icon: ShieldAlert },
  { label: "Vessel Intelligence", to: "/vessel-intelligence", icon: Ship },
  { label: "Investigation Center", to: "/investigations", icon: FolderSearch },
  { label: "Environmental Monitoring", to: "/environmental", icon: Waves },
  { label: "AI Investigation Centre", to: "/ai-intelligence", icon: Bot },
  { label: "Alert Centre", to: "/alerts", icon: Bell },
  { label: "Reports", to: "/reports", icon: FileText },
  { label: "Settings", to: "/settings", icon: Settings },
];

export const AppLayout: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const healthQuery = useApiQuery((signal) => apiClient.getHealth(signal), []);
  const vesselsQuery = useApiQuery((signal) => apiClient.getVessels(undefined, signal), []);
  const casesQuery = useApiQuery((signal) => apiClient.getInvestigations(undefined, signal), []);
  const alertSummaryQuery = useApiQuery((signal) => apiClient.getAlertSummary(signal), [location.pathname]);
  const notifHistoryQuery = useApiQuery((signal) => apiClient.getNotificationHistory(signal), [location.pathname]);

  const unreadAlerts = alertSummaryQuery.data?.unread_count ?? 0;
  const recentNotifs = (notifHistoryQuery.data?.notifications ?? [])
    .filter((n) => n.channel === "IN_APP")
    .slice(0, 5);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const vesselHits =
      vesselsQuery.data?.items
        .filter(
          (v) =>
            v.id.toLowerCase().includes(q) ||
            (v.vessel_name ?? "").toLowerCase().includes(q) ||
            (v.mmsi ?? "").toLowerCase().includes(q) ||
            v.region.toLowerCase().includes(q) ||
            v.macro_region.toLowerCase().includes(q)
        )
        .slice(0, 4)
        .map((v) => ({
          id: v.id,
          title: `${v.id} · ${v.vessel_name ?? "Not available"}`,
          subtitle: `${v.region} · ${v.status}`,
          route: "/coastal-monitoring",
        })) ?? [];

    const caseHits =
      casesQuery.data?.items
        .filter(
          (c) =>
            c.id.toLowerCase().includes(q) ||
            c.title.toLowerCase().includes(q) ||
            c.region.toLowerCase().includes(q)
        )
        .slice(0, 3)
        .map((c) => ({
          id: c.id,
          title: `${c.id} · ${c.title}`,
          subtitle: `Case · ${c.status}`,
          route: "/investigations",
        })) ?? [];

    return [...vesselHits, ...caseHits];
  }, [searchQuery, vesselsQuery.data, casesQuery.data]);

  const apiConnected = healthQuery.data?.status === "ok" && !healthQuery.error;

  const renderSidebarLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 px-2.5 py-4">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onNavigate}
            title={sidebarCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                isActive
                  ? "border border-cyan-500/30 bg-[#0f2342] text-cyan-300"
                  : "border border-transparent text-slate-300 hover:bg-[#0c1c35] hover:text-slate-100"
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#060d18] text-slate-100">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:border-r md:border-[#162945] md:bg-[#081222] transition-all duration-200 ${
          sidebarCollapsed ? "md:w-[70px]" : "md:w-64"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#162945] px-3.5">
          <AppLogo collapsed={sidebarCollapsed} />
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded p-1 text-slate-400 transition hover:bg-[#10223e] hover:text-cyan-300"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderSidebarLinks()}

        <div className="border-t border-[#162945] p-3">
          {!sidebarCollapsed ? (
            <div className="rounded-md border border-[#1a3050] bg-[#0a172b] p-2.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-300">System Status</span>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[10px] ${
                    apiConnected ? "text-teal-300" : "text-rose-300"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      apiConnected ? "bg-teal-400" : "bg-rose-400"
                    }`}
                  />
                  {apiConnected ? "API OK" : "OFFLINE"}
                </span>
              </div>
              <p className="mt-1 text-slate-400">
                CDSE STAC live · Vessels &amp; cases sample
              </p>
            </div>
          ) : (
            <div className="flex justify-center" title={apiConnected ? "API Connected" : "API Offline"}>
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  apiConnected ? "bg-teal-400" : "bg-rose-400"
                }`}
              />
            </div>
          )}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-[#162945] bg-[#081222]">
            <div className="flex h-14 items-center justify-between border-b border-[#162945] px-3.5">
              <AppLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1 text-slate-400 hover:bg-[#10223e] hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarLinks(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top navigation bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#162945] bg-[#071121]/95 px-4 backdrop-blur-sm lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-[#1a3050] p-1.5 text-slate-300 hover:bg-[#0f223d] md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Search interface */}
            <div className="relative w-56 sm:w-80">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search sample vessels, cases, regions..."
                aria-label="Search sample records"
                className="w-full rounded-md border border-[#1a3050] bg-[#0a172b] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-md border border-[#1f395f] bg-[#0b192e] shadow-xl">
                  <div className="border-b border-[#162b49] px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Sample Dataset Matches
                  </div>
                  {searchResults.length > 0 ? (
                    <ul className="divide-y divide-[#132642]">
                      {searchResults.map((hit) => (
                        <li key={hit.id}>
                          <button
                            type="button"
                            onClick={() => {
                              navigate(hit.route);
                              setSearchQuery("");
                            }}
                            className="flex w-full flex-col px-3 py-2 text-left transition hover:bg-[#112543]"
                          >
                            <span className="text-xs font-medium text-slate-100">
                              {hit.title}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {hit.subtitle}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="px-3 py-3 text-xs text-slate-400">
                      No matching sample records found.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden sm:block">
              <SampleDataBadge label="DEMO DATA" />
            </div>

            {/* Live Phase 8 Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                aria-label="Notifications"
                className="relative rounded-md border border-[#1a3050] bg-[#0a172b] p-1.5 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                    {unreadAlerts > 99 ? "99+" : unreadAlerts}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-lg border border-[#1e385c] bg-[#0b182c] p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-[#162b49] pb-2">
                    <span className="text-xs font-semibold text-slate-100">
                      Notifications ({unreadAlerts} unread)
                    </span>
                    <div className="flex items-center gap-2 text-[10px]">
                      {unreadAlerts > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            void apiClient.markNotificationsRead().then(() => {
                              alertSummaryQuery.refetch();
                              notifHistoryQuery.refetch();
                            });
                          }}
                          className="text-cyan-300 hover:underline"
                        >
                          Mark read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowNotifications(false);
                          navigate("/alerts");
                        }}
                        className="rounded border border-cyan-500/40 bg-[#0d2747] px-1.5 py-0.5 font-mono text-cyan-200 hover:bg-[#133763]"
                      >
                        Alert Centre
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto text-xs">
                    {recentNotifs.length === 0 ? (
                      <div className="rounded border border-[#162b49] bg-[#081324] p-2.5 text-[11px] text-slate-400">
                        No live anomaly notifications yet. Open{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            navigate("/alerts");
                          }}
                          className="text-cyan-300 underline"
                        >
                          Alert Centre
                        </button>{" "}
                        to evaluate Phase 6 anomalies.
                      </div>
                    ) : (
                      recentNotifs.map((n) => (
                        <button
                          key={n.notification_id}
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            navigate("/alerts");
                          }}
                          className={`w-full rounded border p-2 text-left transition ${
                            n.is_read
                              ? "border-[#162b49] bg-[#081324]"
                              : "border-cyan-500/35 bg-[#0e203b]"
                          }`}
                        >
                          <p className="font-mono text-[11px] font-semibold text-cyan-200">
                            {n.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">
                            {n.detail}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User profile placeholder */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                aria-label="Operator profile"
                className="flex items-center gap-2 rounded-md border border-[#1a3050] bg-[#0a172b] px-2.5 py-1 text-xs text-slate-200 transition hover:border-cyan-500/40"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/20 text-cyan-300">
                  <User className="h-3.5 w-3.5" />
                </span>
                <span className="hidden md:inline font-medium">Duty Analyst</span>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-lg border border-[#1e385c] bg-[#0b182c] p-3 text-xs shadow-xl">
                  <p className="font-semibold text-slate-100">
                    Operator Placeholder
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Role: Maritime Intelligence Analyst (Phase 1 Local Session)
                  </p>
                  <p className="mt-2 border-t border-[#162b49] pt-2 text-[11px] text-slate-400">
                    Authentication and RBAC are deferred to a future phase.
                  </p>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 px-4 py-5 lg:px-6">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto max-w-[1440px]"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
};
