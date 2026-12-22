import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion as Motion } from "framer-motion";
import {
  Search,
  Bell,
  Moon,
  Sun,
  X,
  Menu,
  User,
  LogOut,
  Mail,
  Shield,
  Clock,
  ChevronRight,
  CreditCard,
  Sparkles,
  Film,
  Tv,
  Zap,
  Headphones,
  HelpCircle,
  Loader2,
  BarChart3,
  Users,
  Plus,
  FileText,
  Settings,
  Clapperboard,
  MapPin,
  Layers,
  Smartphone,
  Image as ImageIcon,
  Compass,
  Crown,
  ShieldCheck,
  Copy,
  Check,
  CheckCheck
} from "lucide-react";
import "./Topbar.css";
import API from "../api/axios";

// Type → colour mapping (matches Notifications page)
const TYPE_COLORS = {
  GENERAL: { bg: "rgba(245, 158, 11, 0.14)", color: "#d97706" },
  SYSTEM: { bg: "rgba(59, 130, 246, 0.14)", color: "#2563eb" },
  PLAN: { bg: "rgba(139, 92, 246, 0.14)", color: "#7c3aed" },
  SIGNUP: { bg: "rgba(16, 185, 129, 0.14)", color: "#047857" },
  LOGIN: { bg: "rgba(59, 130, 246, 0.14)", color: "#2563eb" },
  ACCOUNT: { bg: "rgba(217, 119, 6, 0.14)", color: "#b45309" },
  PROMOTIONAL: { bg: "rgba(244, 63, 94, 0.14)", color: "#e11d48" },
};

// Search category configuration for badges & icons
const SEARCH_CATEGORY_CONFIG = {
  Page: { icon: Compass, color: "#3b82f6", bg: "rgba(59, 130, 246, 0.12)" },
  Action: { icon: Sparkles, color: "#10b981", bg: "rgba(16, 185, 129, 0.12)" },
  User: { icon: User, color: "#3b82f6", bg: "rgba(59, 130, 246, 0.12)" },
  Movie: { icon: Film, color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
  Series: { icon: Tv, color: "#8b5cf6", bg: "rgba(139, 92, 246, 0.12)" },
  Microdrama: { icon: Zap, color: "#ec4899", bg: "rgba(236, 72, 153, 0.12)" },
  "Audio Story": { icon: Headphones, color: "#10b981", bg: "rgba(16, 185, 129, 0.12)" },
  Plan: { icon: CreditCard, color: "#06b6d4", bg: "rgba(6, 182, 212, 0.12)" },
  Notification: { icon: Bell, color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
  Category: { icon: Layers, color: "#a78bfa", bg: "rgba(167, 139, 250, 0.12)" },
  Banner: { icon: ImageIcon, color: "#ff7a1a", bg: "rgba(255, 122, 26, 0.12)" },
  Help: { icon: HelpCircle, color: "#6366f1", bg: "rgba(99, 102, 241, 0.12)" },
};

// Admin panel pages, navigation elements & quick actions
const ADMIN_PAGES_AND_ACTIONS = [
  { title: "Google Analytics", subtitle: "Business metrics and server event delivery", link: "/dashboard/analytics", type: "Page", icon: BarChart3, keywords: ["analytics", "ga4", "google analytics", "revenue", "tracking"] },
  { title: "Dashboard Overview", subtitle: "Analytics, Stats & Charts", link: "/dashboard", type: "Page", icon: BarChart3, keywords: ["home", "dashboard", "stats", "overview", "analytics", "charts"] },
  { title: "Users Management", subtitle: "User accounts, registered users", link: "/dashboard/users", type: "Page", icon: Users, keywords: ["users", "accounts", "customers", "members", "profiles"] },
  { title: "Media Categories", subtitle: "Genres, labels & categories", link: "/dashboard/categories", type: "Page", icon: Layers, keywords: ["categories", "genres", "labels", "tags"] },
  { title: "Intro Screens", subtitle: "App onboarding & intro slides", link: "/dashboard/intro-screens", type: "Page", icon: Smartphone, keywords: ["intro", "onboarding", "screens", "slides"] },
  { title: "Home Banners", subtitle: "Hero banners & slider carousels", link: "/dashboard/home-banners", type: "Page", icon: ImageIcon, keywords: ["banners", "slides", "hero", "promotions", "home banner"] },
  { title: "Add Content", subtitle: "Upload movies, series & microdramas", link: "/dashboard/add-content", type: "Action", icon: Plus, keywords: ["add content", "upload movie", "add series", "upload video", "create content"] },
  { title: "Content Library", subtitle: "Manage Movies, Series & Microdramas", link: "/dashboard/content", type: "Page", icon: Film, keywords: ["content", "library", "movies", "series", "microdramas", "films", "shows"] },
  { title: "Add AI Reel", subtitle: "Upload short AI video reels", link: "/dashboard/add-ai-reel", type: "Action", icon: Plus, keywords: ["add ai reel", "upload reel", "create reel", "short video"] },
  { title: "AI Reels", subtitle: "AI reel feeds & video management", link: "/dashboard/ai-reels", type: "Page", icon: Clapperboard, keywords: ["reels", "ai reels", "shorts", "videos"] },
  { title: "Add Audio Story", subtitle: "Upload podcasts & audio narrations", link: "/dashboard/add-audio-story", type: "Action", icon: Plus, keywords: ["add audio", "upload podcast", "narration", "create audio"] },
  { title: "Audio Stories", subtitle: "Podcasts & audio content library", link: "/dashboard/audio-content", type: "Page", icon: Headphones, keywords: ["audio", "podcasts", "stories", "episodes", "narration"] },
  { title: "Subscription Plans", subtitle: "Pricing plans, features & tiers", link: "/dashboard/plans", type: "Page", icon: CreditCard, keywords: ["plans", "pricing", "subscriptions", "tiers", "payment", "passes"] },
  { title: "Promo Codes", subtitle: "Subscription discounts", link: "/dashboard/promo", type: "Page", icon: CreditCard, keywords: ["promo codes", "discounts", "coupons"] },
  { title: "Vouchers", subtitle: "Single-use subscription access", link: "/dashboard/vouchers", type: "Page", icon: CreditCard, keywords: ["vouchers", "gift codes", "redeem"] },
  { title: "Subscribed Users", subtitle: "Active VIP & paid subscribers", link: "/dashboard/pricing", type: "Page", icon: User, keywords: ["subscribed users", "vip members", "active plans", "subscribers"] },
  { title: "Admin Activity", subtitle: "Signups, logins and account requests", link: "/dashboard/admin-activity", type: "Page", icon: Bell, keywords: ["alerts", "admin activity", "login", "deletion"] },
  { title: "Notifications Hub", subtitle: "Broadcast alerts & user push notifications", link: "/dashboard/notifications", type: "Page", icon: Bell, keywords: ["notifications", "broadcast", "alerts", "push", "send message"] },
  { title: "Legal Documents", subtitle: "Privacy policy, terms & legal agreements", link: "/dashboard/legal", type: "Page", icon: FileText, keywords: ["legal", "privacy", "terms", "policy", "agreement"] },
  { title: "Help Center", subtitle: "FAQs, support knowledgebase & articles", link: "/dashboard/help", type: "Page", icon: HelpCircle, keywords: ["help", "support", "faq", "kb", "knowledgebase"] },
  { title: "Company Info", subtitle: "Branding, contact details & address", link: "/dashboard/company-info", type: "Page", icon: MapPin, keywords: ["company", "branding", "contact", "address", "about"] },
  { title: "Settings", subtitle: "System configurations & admin settings", link: "/dashboard/settings", type: "Page", icon: Settings, keywords: ["settings", "config", "admin settings", "system"] },
];

const formatNotifTime = (dateValue) => {
  if (!dateValue || Number.isNaN(Date.parse(dateValue))) return "Date unavailable";
  const date = new Date(dateValue);
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
};

const formatNotifExactTime = (value) => value && !Number.isNaN(Date.parse(value))
  ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) + " IST"
  : undefined;

export default function Topbar({ theme, toggleTheme, toggleSidebar, toggleCollapse }) {
  const navigate = useNavigate();
  const [adminName, setAdminName] = useState("Admin");
  const [adminData, setAdminData] = useState(null);

  // ── Global Search state ─────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [results, setResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef(null);
  const searchTimerRef = useRef(null);

  // ── Notification state ──────────────────────────────────────────────
  const [inbox, setInbox] = useState(null);
  const [notifError, setNotifError] = useState("");
  const [readError, setReadError] = useState("");
  const [readingId, setReadingId] = useState(null);
  const inboxRequest = useRef(0);
  const notifCount = inbox?.unreadCount ?? 0;
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifFilter, setNotifFilter] = useState("unread");
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const notifRef = useRef(null);

  // Dropdown + Modal states
  const [showMenu, setShowMenu] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // ================= FETCH ADMIN =================
  useEffect(() => {
    fetchAdmin();
    fetchNotifications();

    const whenVisible = () => {
      if (document.visibilityState === "visible") fetchNotifications();
    };
    const interval = setInterval(whenVisible, 60_000);
    document.addEventListener("visibilitychange", whenVisible);
    window.addEventListener("admin-activity-updated", whenVisible);
    return () => {
      inboxRequest.current++;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", whenVisible);
      window.removeEventListener("admin-activity-updated", whenVisible);
    };
  }, []);

  const fetchAdmin = async () => {
    try {
      const res = await API.get("/admin/auth/profile");
      setAdminName(res.data.admin.name);
      setAdminData(res.data.admin);
    } catch (err) {
      console.error("Failed to fetch admin:", err);
    }
  };

  // ================= FETCH NOTIFICATIONS =================
  const fetchNotifications = async () => {
    const request = ++inboxRequest.current;
    setNotifLoading(true);
    try {
      const res = await API.get("/admin/activity/inbox");
      const data = res.data?.data;
      if (res.data?.success !== true || !Array.isArray(data?.recent) || !Array.isArray(data?.unread)
        || !Number.isSafeInteger(data.totalCount) || !Number.isSafeInteger(data.unreadCount)) {
        throw new Error("Invalid notification inbox");
      }
      if (request !== inboxRequest.current) return;
      setInbox(data);
      setNotifError("");
    } catch {
      if (request === inboxRequest.current) setNotifError("Could not load notifications");
    } finally {
      if (request === inboxRequest.current) setNotifLoading(false);
    }
  };

  const markAsRead = async (id) => {
    if (readingId || markingAllRead) return;
    setReadingId(id);
    setReadError("");
    try {
      const res = await API.patch(`/admin/activity/${encodeURIComponent(id)}/read`);
      if (res.data?.success !== true) throw new Error("Read update failed");
      window.dispatchEvent(new Event("admin-activity-updated"));
    } catch {
      setReadError("Could not mark this notification as read. Try again.");
    } finally {
      setReadingId(null);
    }
  };

  const markAllAsRead = async () => {
    if (!notifCount || markingAllRead || readingId) return;
    setMarkingAllRead(true);
    setReadError("");
    try {
      const res = await API.patch("/admin/activity/mark-all-read");
      if (res.data?.success !== true) throw new Error("Read update failed");
      window.dispatchEvent(new Event("admin-activity-updated"));
    } catch {
      setReadError("Could not mark all as read. Try again.");
    } finally {
      setMarkingAllRead(false);
    }
  };

  const displayedNotifs = (notifFilter === "unread" ? inbox?.unread : inbox?.recent) ?? [];
  const matchingCount = notifFilter === "unread" ? notifCount : inbox?.totalCount ?? 0;

  // ================= OMNI-SEARCH HANDLER =================
  const executeSearch = useCallback(async (query) => {
    const cleanQ = query.trim().toLowerCase();
    if (!cleanQ) {
      setResults([]);
      setSearchLoading(false);
      setSearchOpen(false);
      return;
    }

    setSearchLoading(true);
    setSearchOpen(true);

    // 1. Filter Admin Pages & Actions locally
    const matchedPages = ADMIN_PAGES_AND_ACTIONS.filter((p) => {
      return (
        p.title.toLowerCase().includes(cleanQ) ||
        p.subtitle.toLowerCase().includes(cleanQ) ||
        p.keywords.some((k) => k.includes(cleanQ))
      );
    }).map((p) => ({
      _id: `page-${p.title}`,
      title: p.title,
      subtitle: p.subtitle,
      type: p.type,
      link: p.link,
      customIcon: p.icon,
    }));

    // 2. Search Database Entities via Backend API
    try {
      const res = await API.get(`/admin/search?q=${encodeURIComponent(cleanQ)}`);
      const dbResults = res.data.data || [];
      setResults([...matchedPages, ...dbResults].slice(0, 14));
    } catch (err) {
      console.error("Search error:", err);
      setResults(matchedPages);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const handleSearchChange = (value) => {
    setSearch(value);
    if (!value.trim()) {
      setResults([]);
      setSearchOpen(false);
      setSearchLoading(false);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      return;
    }

    setSearchOpen(true);
    setSearchLoading(true);

    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      executeSearch(value);
    }, 220);
  };

  const handleSelect = (item) => {
    if (item.link) {
      if (["Movie", "Series", "Microdrama"].includes(item.type)) {
        const contentTypeMap = {
          Movie: "movies",
          Series: "series",
          Microdrama: "microdramas",
        };
        navigate(item.link, { state: { contentType: contentTypeMap[item.type] || "movies" } });
      } else {
        navigate(item.link);
      }
    } else if (item.type === "User") {
      navigate("/dashboard/users");
    } else if (["Movie", "Series", "Microdrama"].includes(item.type)) {
      navigate("/dashboard/content", { state: { contentType: item.type.toLowerCase() + (item.type === "Series" ? "" : "s") } });
    } else if (item.type === "Audio Story") {
      navigate("/dashboard/audio-content");
    } else if (item.type === "Help") {
      navigate("/dashboard/help");
    } else if (item.type === "Plan") {
      navigate("/dashboard/plans");
    }

    setSearch("");
    setResults([]);
    setSearchOpen(false);
  };

  const handleClearSearch = () => {
    setSearch("");
    setResults([]);
    setSearchOpen(false);
  };

  // Close dropdowns on outside click or Escape key
  useEffect(() => {
    const handler = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };

    const keyHandler = (e) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setSearchOpen(false);
        setShowProfile(false);
        setShowMenu(false);
      }
    };

    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", keyHandler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
    };
  }, []);

  // ================= LOGOUT =================
  const handleLogout = () => {
    localStorage.clear();
    window.location.href = "/";
  };

  // ================= CLOSE MENU =================
  useEffect(() => {
    const handleClickOutside = () => setShowMenu(false);
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, []);

  return (
    <>
      <header className="topbar">
        {/* LEFT — Greeting */}
        <div className="topbar-left">
          <button
            className="mobile-menu-btn"
            onClick={() => {
              if (window.innerWidth <= 991) {
                toggleSidebar && toggleSidebar();
              } else {
                toggleCollapse && toggleCollapse();
              }
            }}
            title="Toggle Sidebar"
          >
            <Menu size={22} />
          </button>
          <div className="topbar-info">
            <h2 className="topbar-greeting">
              Welcome back, <span className="topbar-name">{adminName}</span>
            </h2>
            <p className="topbar-date">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
        </div>

        {/* RIGHT — Actions */}
        <div className="topbar-actions">
          {/* ── Global Search Bar ── */}
          <div className="topbar-search-container" ref={searchRef}>
            <div className={`topbar-search ${searchOpen ? "search-focused" : ""}`}>
              {searchLoading ? (
                <Loader2 size={16} className="search-ico search-spin" />
              ) : (
                <Search size={16} className="search-ico" />
              )}

              <input
                type="text"
                placeholder="Search pages, actions, movies, users..."
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                onFocus={() => {
                  if (search.trim()) setSearchOpen(true);
                }}
              />

              {search && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={handleClearSearch}
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* 🔥 SEARCH RESULTS DROPDOWN */}
            {searchOpen && (
              <div className="search-dropdown-panel">
                {searchLoading ? (
                  <div className="search-dropdown-state">
                    <Loader2 size={18} className="search-spin" />
                    <span>Searching database...</span>
                  </div>
                ) : results.length === 0 ? (
                  <div className="search-dropdown-state">
                    <Search size={22} opacity={0.3} />
                    <p className="search-empty-msg">No results found for &ldquo;{search}&rdquo;</p>
                    <span className="search-empty-sub">Try searching by title, user email, or genre</span>
                  </div>
                ) : (
                  <div className="search-results-list">
                    <div className="search-dropdown-header">
                      <span>Search Results ({results.length})</span>
                    </div>

                    {results.map((item, i) => {
                      const catConfig = SEARCH_CATEGORY_CONFIG[item.type] || SEARCH_CATEGORY_CONFIG.User;
                      const IconComponent = item.customIcon || catConfig.icon;

                      return (
                        <div
                          key={item._id || i}
                          className="search-item-row"
                          onClick={() => handleSelect(item)}
                        >
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.title}
                              className="search-item-thumb"
                              onError={(e) => { e.target.style.display = "none"; }}
                            />
                          ) : (
                            <div
                              className="search-item-icon-box"
                              style={{ background: catConfig.bg, color: catConfig.color }}
                            >
                              <IconComponent size={15} />
                            </div>
                          )}

                          <div className="search-item-details">
                            <span className="search-item-title">{item.title || item.name}</span>
                            {item.subtitle && (
                              <span className="search-item-sub">{item.subtitle}</span>
                            )}
                          </div>

                          <span
                            className="search-item-badge"
                            style={{ background: catConfig.bg, color: catConfig.color }}
                          >
                            {item.type}
                          </span>

                          <ChevronRight size={14} className="search-item-arrow" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Notification Bell ── */}
          <div className="notif-bell-wrap" ref={notifRef}>
            <button
              type="button"
              className={`action-btn notif-btn ${notifOpen ? "notif-btn-active" : ""}`}
              title="Notifications"
              aria-expanded={notifOpen}
              aria-controls={notifOpen ? "admin-notification-panel" : undefined}
              aria-label={notifCount ? `Notifications, ${notifCount} unread` : "Notifications"}
              onClick={() => {
                if (!notifOpen) {
                  setReadError("");
                  fetchNotifications();
                }
                setNotifOpen(!notifOpen);
              }}
            >
              <Bell size={19} />
              {notifCount > 0 && (
                <span className="notif-badge">
                  {notifCount > 99 ? "99+" : notifCount}
                </span>
              )}
            </button>

            {/* ── Dropdown panel ── */}
            <AnimatePresence>
              {notifOpen && (
                <Motion.div
                  className="notif-panel"
                  id="admin-notification-panel"
                  role="region"
                  aria-labelledby="admin-notification-title"
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                >
                  {/* Header */}
                  <div className="notif-panel-head">
                    <div className="notif-panel-head-left">
                      <span className="notif-panel-icon-box">
                        <Bell size={15} />
                      </span>
                      <div className="notif-panel-head-title-wrap">
                        <h2 className="notif-panel-title" id="admin-notification-title">Admin Activity</h2>
                      </div>
                    </div>

                    <div className="notif-panel-head-actions">
                      {notifCount > 0 && (
                        <button
                          type="button"
                          className="notif-mark-all-btn"
                          onClick={markAllAsRead}
                          disabled={markingAllRead || Boolean(readingId)}
                          aria-label="Mark all as read"
                          title="Mark all as read"
                        >
                          {markingAllRead ? (
                            <Loader2 size={13} className="search-spin" />
                          ) : (
                            <CheckCheck size={13} />
                          )}
                          <span>Mark all read</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="notif-panel-close"
                        onClick={() => setNotifOpen(false)}
                        title="Close notifications"
                        aria-label="Close notifications"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Quick Filter Switch */}
                  <div className="notif-panel-filter-bar">
                    <div className="segmented-switch notif-popup-switch" role="group" aria-label="Notification filter">
                      {[
                        { id: "unread", label: inbox ? `Unread (${notifCount})` : "Unread" },
                        { id: "all", label: inbox ? `All (${inbox.totalCount})` : "All" },
                      ].map((tab) => {
                        const isActive = notifFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            aria-pressed={isActive}
                            className={`segmented-switch-btn notif-popup-switch-btn ${isActive ? "active" : ""}`}
                            onClick={() => setNotifFilter(tab.id)}
                          >
                            {isActive && (
                              <Motion.div
                                layoutId="notifPopupFilterPill"
                                className="segmented-switch-active-bg"
                                transition={{ type: "spring", stiffness: 460, damping: 34 }}
                              />
                            )}
                            <span className="segmented-switch-label">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Body */}
                  {(readError || (inbox && notifError)) && (
                    <div className="notif-panel-notice" role="status">
                      <span>{readError || "Could not refresh. Showing the last loaded notifications."}</span>
                      {notifError && <button type="button" onClick={fetchNotifications}>Retry</button>}
                    </div>
                  )}
                  <div className="notif-panel-body" aria-busy={notifLoading}>
                    {!inbox && notifError ? (
                      <div className="notif-panel-empty" role="status">
                        <p className="notif-empty-title">Could not load notifications</p>
                        <button type="button" className="notif-panel-retry" onClick={fetchNotifications}>Retry</button>
                      </div>
                    ) : !inbox ? (
                      <div className="notif-panel-empty">
                        <span className="notif-spin-icon"><Clock size={20} /></span>
                        <p className="notif-empty-title">Loading updates...</p>
                        <p className="notif-empty-sub">Fetching the latest records.</p>
                      </div>
                    ) : displayedNotifs.length === 0 ? (
                      <div className="notif-panel-empty">
                        <div className="notif-empty-bell-icon">
                          {notifFilter === "unread" ? <CheckCheck size={24} /> : <Bell size={24} />}
                        </div>
                        <p className="notif-empty-title">
                          {notifFilter === "unread" ? "No unread notifications" : "No notifications yet"}
                        </p>
                        <p className="notif-empty-sub">
                          {notifFilter === "unread"
                            ? "Switch to All to see recent notifications."
                            : "Signups, logins and deletion requests will appear here."}
                        </p>
                      </div>
                    ) : (
                      displayedNotifs.map((n) => {
                        const typeKey = n.type?.toUpperCase() || "GENERAL";
                        const cfg = TYPE_COLORS[typeKey] || TYPE_COLORS.GENERAL;
                        const summaryText = n.message;
                        const date = n.sentAt || n.createdAt;
                        return (
                          <article key={n._id} className={`notif-panel-item ${n.isRead ? "is-read" : "is-unread"}`}>
                            <div
                              className="notif-panel-item-icon"
                              style={{ background: cfg.bg, color: cfg.color }}
                            >
                              {n.type === "LOGIN" ? (
                                <User size={15} />
                              ) : n.type === "SIGNUP" ? (
                                <Users size={15} />
                              ) : n.type === "ACCOUNT" || n.type === "SYSTEM" ? (
                                <Shield size={15} />
                              ) : n.type === "PLAN" ? (
                                <CreditCard size={15} />
                              ) : n.type === "PROMOTIONAL" ? (
                                <Sparkles size={15} />
                              ) : (
                                <Bell size={15} />
                              )}
                            </div>

                            <div className="notif-panel-text">
                              <div className="notif-panel-item-row">
                                <p className="notif-panel-item-title">
                                  {n.title}
                                </p>
                                {!n.isRead && <span className="notif-unread-dot" role="img" aria-label="Unread" />}
                              </div>

                              {summaryText && (
                                <p className="notif-panel-item-msg">{summaryText}</p>
                              )}

                              <div className="notif-panel-item-meta">
                                <span
                                  className="notif-panel-type-tag"
                                  style={{ background: cfg.bg, color: cfg.color }}
                                >
                                  {typeKey}
                                </span>
                                <time className="notif-panel-item-date" title={formatNotifExactTime(date)}>
                                  {formatNotifTime(date)}
                                </time>
                              </div>
                            </div>

                            {n.isRead ? <span className="notif-read-action-spacer" aria-hidden="true" /> : (
                              <button
                                className="notif-read-action"
                                type="button"
                                title="Mark as read"
                                aria-label={`Mark as read: ${n.title}`}
                                disabled={markingAllRead || Boolean(readingId)}
                                onClick={() => markAsRead(n._id)}
                              >
                                {readingId === n._id ? <Loader2 size={15} className="search-spin" /> : <Check size={15} />}
                              </button>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>

                  {/* Footer */}
                  <div className="notif-panel-foot">
                    {matchingCount > displayedNotifs.length && (
                      <span className="notif-preview-count">Showing {displayedNotifs.length} of {matchingCount}</span>
                    )}
                    <button
                      type="button"
                      className="notif-panel-view-all"
                      onClick={() => {
                        navigate("/dashboard/admin-activity");
                        setNotifOpen(false);
                      }}
                    >
                      <span>View all activity</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </Motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Modern Premium Theme Toggle Switch */}
          <button
            type="button"
            className={`theme-toggle-switch ${theme}`}
            onClick={toggleTheme}
            title={`Switch to ${theme === "dark" ? "Light" : "Dark"} mode`}
            aria-label="Toggle Theme"
          >
            <div className="theme-switch-track">
              <div className="theme-switch-thumb">
                {theme === "dark" ? <Moon size={12} /> : <Sun size={12} />}
              </div>
            </div>
          </button>

          {/* Avatar + Dropdown */}
          <div className="admin-menu">
            <div
              className="admin-avatar"
              title={adminName}
              onClick={(e) => {
                e.stopPropagation();
                setShowMenu(!showMenu);
              }}
            >
              {adminName.charAt(0).toUpperCase()}
            </div>

            {showMenu && (
              <div className="dropdown-menu">
                <div
                  className="dropdown-item"
                  onClick={() => {
                    setShowProfile(true);
                    setShowMenu(false);
                  }}
                  style={{ display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <User size={16} /> View Profile
                </div>

                <div
                  className="dropdown-item logout"
                  onClick={handleLogout}
                  style={{ display: "flex", alignItems: "center", gap: "8px" }}
                >
                  <LogOut size={16} /> Logout
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ================= ADMIN PROFILE MODAL ================= */}
      {showProfile && (
        <div
          className="admin-profile-overlay"
          onClick={() => setShowProfile(false)}
        >
          <div
            className="admin-profile-card"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-profile-title"
          >
            {/* Top decorative gradient banner */}
            <div className="admin-profile-banner">
              <div className="admin-profile-banner-badge">
                <Sparkles size={13} className="banner-sparkle-icon" />
                <span>Masti Adda OTT Admin</span>
              </div>
              <button
                className="admin-profile-close-btn"
                onClick={() => setShowProfile(false)}
                aria-label="Close Profile Modal"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Profile Core Body */}
            <div className="admin-profile-body">
              {/* Floating Avatar with online pulse */}
              <div className="admin-profile-avatar-wrapper">
                <div className="admin-profile-avatar-ring">
                  <div className="admin-profile-avatar">
                    {adminName.charAt(0).toUpperCase()}
                  </div>
                </div>
                <div className="admin-profile-online-badge" title="Status: Online & Authenticated">
                  <span className="admin-profile-pulse-dot" />
                  <span>ONLINE</span>
                </div>
              </div>

              {/* Title & Badges */}
              <div className="admin-profile-identity">
                <h2 id="admin-profile-title" className="admin-profile-name">
                  {adminData?.name || adminName || "Administrator"}
                </h2>
                <div className="admin-profile-roles">
                  <span className="admin-role-badge">
                    <Crown size={12} />
                    <span>{adminData?.role || "SUPER ADMIN"}</span>
                  </span>
                  <span className="admin-verified-badge">
                    <ShieldCheck size={12} />
                    <span>Verified Root</span>
                  </span>
                </div>
              </div>

              {/* Quick Stats Strip */}
              <div className="admin-profile-stats-strip">
                <div className="admin-stat-item">
                  <span className="admin-stat-label">System Role</span>
                  <span className="admin-stat-val text-brand">{adminData?.role || "ADMIN"}</span>
                </div>
                <div className="admin-stat-divider" />
                <div className="admin-stat-item">
                  <span className="admin-stat-label">Access</span>
                  <span className="admin-stat-val text-green">Full Root</span>
                </div>
                <div className="admin-stat-divider" />
                <div className="admin-stat-item">
                  <span className="admin-stat-label">Security</span>
                  <span className="admin-stat-val text-purple">Protected</span>
                </div>
              </div>

              {/* Detailed Info Cards */}
              <div className="admin-profile-details">
                {/* Email Item with interactive Copy button */}
                <div className="admin-detail-card">
                  <div className="admin-detail-icon mail-icon">
                    <Mail size={16} />
                  </div>
                  <div className="admin-detail-content">
                    <span className="admin-detail-label">Email Address</span>
                    <span className="admin-detail-value" title={adminData?.email || "admin@gmail.com"}>
                      {adminData?.email || "admin@gmail.com"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`admin-copy-btn ${copiedEmail ? "copied" : ""}`}
                    onClick={() => {
                      const emailToCopy = adminData?.email || "admin@gmail.com";
                      navigator.clipboard?.writeText(emailToCopy);
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 2000);
                    }}
                    title="Copy Email Address"
                  >
                    {copiedEmail ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedEmail ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                {/* Access Level Item */}
                <div className="admin-detail-card">
                  <div className="admin-detail-icon shield-icon">
                    <Shield size={16} />
                  </div>
                  <div className="admin-detail-content">
                    <span className="admin-detail-label">Access Level</span>
                    <span className="admin-detail-value">Full Permissions</span>
                  </div>
                  <span className="admin-detail-pill active">Read & Write</span>
                </div>

                {/* Session & Security Item */}
                <div className="admin-detail-card">
                  <div className="admin-detail-icon clock-icon">
                    <Clock size={16} />
                  </div>
                  <div className="admin-detail-content">
                    <span className="admin-detail-label">Active Session</span>
                    <span className="admin-detail-value">Current Session</span>
                  </div>
                  <span className="admin-detail-pill live">Live Now</span>
                </div>
              </div>

              {/* Action Buttons Footer */}
              <div className="admin-profile-footer">
                <button
                  type="button"
                  className="admin-profile-btn secondary"
                  onClick={() => {
                    setShowProfile(false);
                    navigate("/dashboard/settings");
                  }}
                >
                  <Settings size={15} />
                  <span>Admin Settings</span>
                </button>
                <button
                  type="button"
                  className="admin-profile-btn danger"
                  onClick={handleLogout}
                >
                  <LogOut size={15} />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}