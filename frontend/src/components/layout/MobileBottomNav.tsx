import {
  LayoutDashboard,
  Zap,
  Users,
  FileText,
  Trophy,
  ClipboardCheck,
  QrCode,
  UtensilsCrossed,
  Wand2,
  Menu,
  Timer,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useAuth } from "@/contexts/AuthContext";
import { useSidebar } from "@/components/ui/sidebar";

export function MobileBottomNav() {
  const { role } = useAuth();
  const { toggleSidebar } = useSidebar();

  const items =
    role === "admin"
      ? [
          { label: "Home", url: "/admin", icon: LayoutDashboard, end: true },
          { label: "Teams", url: "/admin/teams", icon: Users },
          { label: "Food QR", url: "/admin/food-tokens", icon: UtensilsCrossed },
          { label: "Wizard", url: "/admin/setup-wizard", icon: Wand2 },
        ]
      : role === "organizer"
      ? [
          { label: "Check-In", url: "/organizer", icon: ClipboardCheck, end: true },
          { label: "Timer", url: "/timer", icon: Timer },
        ]
      : role === "food_distributor"
      ? [
          { label: "Food Scan", url: "/food-distributor", icon: QrCode, end: true },
          { label: "Timer", url: "/timer", icon: Timer },
        ]
      : role === "jury"
      ? [
          { label: "Home", url: "/jury", icon: LayoutDashboard, end: true },
          { label: "Evaluate", url: "/jury/evaluations", icon: ClipboardCheck },
          { label: "Board", url: "/leaderboard", icon: Trophy },
        ]
      : [
          { label: "Hub", url: "/student", icon: LayoutDashboard, end: true },
          { label: "Events", url: "/student/hackathons", icon: Zap },
          { label: "Team", url: "/student/team", icon: Users },
          { label: "Submit", url: "/student/submissions", icon: FileText },
        ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-border/60 bg-background/95 backdrop-blur-xl pb-safe shadow-[0_-4px_24px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-stretch justify-around h-16 px-1">
        {items.map((item) => (
          <NavLink
            key={item.url}
            to={item.url}
            end={item.end}
            className="flex-1 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-xl mx-0.5 my-1"
            activeClassName="text-primary bg-primary/10"
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate max-w-[68px]">{item.label}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={toggleSidebar}
          className="flex-1 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors rounded-xl mx-0.5 my-1"
        >
          <Menu className="h-4 w-4 shrink-0" />
          <span>Menu</span>
        </button>
      </div>
    </nav>
  );
}
