import { useCallback, useEffect, useRef, useState } from "react";
import "./Sidebar.css";
import { NavLink } from "react-router-dom";
// import { BarChart3, Users, UserX, Plus, Film, FileText, HelpCircle, CreditCard, Settings, LogOut } from "lucide-react";
import { X, BarChart3, Users, UserX, Plus, Film, FileText, HelpCircle, CreditCard, Settings, Star, Bell, MessageSquare, Clapperboard, MapPin, Layers, Smartphone, Image as ImageIcon, Headphones, ChevronLeft, ChevronRight, LayoutTemplate, Tag, Ticket } from "lucide-react";

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3, color: "#FF7A1A" },
  { id: "analytics", label: "Analytics", icon: BarChart3, color: "#e88439" },
  { id: "users", label: "Users", icon: Users, color: "#3b82f6" },
  { id: "delete-account-requests", label: "Delete Account Requests", icon: UserX, color: "#ef4444" },
  { id: "categories", label: "Categories", icon: Layers, color: "#a78bfa" },
  { id: "intro-screens", label: "Intro Screens", icon: Smartphone, color: "#ff4757" },
  { id: "home-banners", label: "Home Banners", icon: ImageIcon, color: "#FF7A1A" },
  { id: "webpage-layout", label: "Webpage Layout", icon: LayoutTemplate, color: "#FFD11A" },
  { id: "add-content", label: "Add Content", icon: Plus, color: "#10b981" },
  { id: "content", label: "Content Library", icon: Film, color: "#f59e0b" },
  { id: "add-ai-reel", label: "Add AI Reel", icon: Plus, color: "#10b981" },
  { id: "ai-reels", label: "AI Reels", icon: Clapperboard, color: "#8b5cf6" },
  { id: "add-audio-story", label: "Add Audio Story", icon: Plus, color: "#10b981" },
  { id: "audio-content", label: "Audio Stories", icon: Headphones, color: "#f59e0b" },
  // { id: "add-drama", label: "Add Short Drama", icon: Plus, color: "#a78bfa" },
  // { id: "dramas", label: "Short Dramas", icon: Clapperboard, color: "#8b5cf6" },
  // { id: "ratings", label: "Ratings", icon: Star, color: "#facc15" },
  { id: "plans", label: "Subscription Plans", icon: CreditCard, color: "#ec4899" },
  { id: "promo", label: "Promo Codes", icon: Tag, color: "#e88439" },
  { id: "vouchers", label: "Vouchers", icon: Ticket, color: "#8b5cf6" },
  { id: "pricing", label: "Subscribed Users", icon: CreditCard, color: "#ec4899" },
  { id: "notifications", label: "Notifications", icon: Bell, color: "#f59e0b" },
  // { id: "support", label: "Support", icon: MessageSquare, color: "#06b6d4" },
  { id: "legal", label: "Legal", icon: FileText, color: "#8b5cf6" },
  { id: "help", label: "Help Center", icon: HelpCircle, color: "#06b6d4" },
  { id: "company-info", label: "Company Info", icon: MapPin, color: "#0ea5e9" },
  { id: "settings", label: "Settings", icon: Settings, color: "#64748b" },
];

export default function Sidebar({ showSidebar, toggleSidebar, isCollapsed, toggleCollapse, closeSidebar }) {
  const navRef = useRef(null);
  const scrollTimerRef = useRef(null);
  const [scrollState, setScrollState] = useState({
    fadeTop: false,
    fadeBottom: false,
    isScrolling: false,
  });

  const syncScrollFades = useCallback((markScrolling = false) => {
    const el = navRef.current;
    if (!el) return;
    const fadeTop = el.scrollTop > 4;
    const fadeBottom = el.scrollTop + el.clientHeight < el.scrollHeight - 4;

    setScrollState((prev) => {
      const nextScrolling = markScrolling ? true : prev.isScrolling;
      if (
        prev.fadeTop === fadeTop &&
        prev.fadeBottom === fadeBottom &&
        prev.isScrolling === nextScrolling
      ) {
        return prev;
      }
      return { fadeTop, fadeBottom, isScrolling: nextScrolling };
    });

    if (markScrolling) {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        setScrollState((prev) => (prev.isScrolling ? { ...prev, isScrolling: false } : prev));
      }, 650);
    }
  }, []);

  useEffect(() => {
    syncScrollFades(false);
    const onResize = () => syncScrollFades(false);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, [isCollapsed, showSidebar, syncScrollFades]);

  const navClassName = [
    "sidebar-nav",
    scrollState.fadeTop ? "fade-top" : "",
    scrollState.fadeBottom ? "fade-bottom" : "",
    scrollState.isScrolling ? "is-scrolling" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <aside className={`sidebar ${showSidebar ? "open" : ""} ${isCollapsed ? "collapsed" : ""}`}>
      {/* ── Brand ── */}
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <img src="/favicon.jpeg" alt="Logo" />
        </div>
        <div className="sidebar-brand-text">
          <div className="sidebar-title">Masti Adda</div>
          <div className="sidebar-tag">Admin Panel</div>
        </div>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={toggleCollapse}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label="Toggle Sidebar"
        >
          {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={16} />}
        </button>
        <button type="button" className="mobile-close-btn" onClick={toggleSidebar}>
          <X size={20} />
        </button>
      </div>

      <div className="sidebar-divider" />

      {/* ── Nav ── */}
      <nav ref={navRef} className={navClassName} onScroll={() => syncScrollFades(true)}>
        {NAV.map((item) => {
          const toPath = item.id === "dashboard" ? "/dashboard" : `/dashboard/${item.id}`;
          return (
            <NavLink
              key={item.id}
              to={toPath}
              end={item.id === "dashboard"}
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              style={({ isActive }) => (isActive ? { "--accent": item.color } : undefined)}
              onClick={() => closeSidebar && closeSidebar()}
              data-tooltip={item.label}
            >
              {({ isActive }) => (
                <>
                  <span className="nav-icon-wrap" style={isActive ? { color: item.color } : undefined}>
                    <item.icon size={20} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                  {isActive && <span className="nav-pill" style={{ background: item.color }} />}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}
