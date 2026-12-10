import {
  LayoutDashboard,
  Trophy,
  Users,
  Settings,
  ClipboardCheck,
  Timer,
  FolderKanban,
  Zap,
  UserPlus,
  Upload,
  Wand2,
  ShieldCheck,
  UserCheck,
  UtensilsCrossed,
  LogOut,
  User,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { NotificationsDropdown } from "./NotificationsDropdown";
import { MobileBottomNav } from "./MobileBottomNav";
import logo from "@/assets/logo.png";

const adminNavGroups = [
  {
    label: "Command Center",
    items: [
      { title: "Admin Dashboard", url: "/admin", icon: LayoutDashboard, end: true },
      { title: "Setup Wizard", url: "/admin/setup-wizard", icon: Wand2 },
      { title: "Hackathons", url: "/admin/hackathons", icon: Zap },
      { title: "Domains", url: "/admin/domains", icon: FolderKanban },
      { title: "Phases & Schedule", url: "/admin/phases", icon: Timer },
    ],
  },
  {
    label: "Operations",
    items: [
      { title: "Organizers", url: "/admin/organizers", icon: UserCheck },
      { title: "Food Tokens & QR", url: "/admin/food-tokens", icon: UtensilsCrossed },
      { title: "Users & Jury", url: "/admin/users", icon: Users },
      { title: "Teams & Participants", url: "/admin/teams", icon: Users },
      { title: "Join & College Requests", url: "/admin/join-requests", icon: UserPlus },
      { title: "Bulk Upload", url: "/admin/bulk-upload", icon: Upload },
      { title: "Jury Assignments", url: "/admin/jury-assignments", icon: ClipboardCheck },
    ],
  },
  {
    label: "Results & Config",
    items: [
      { title: "Leaderboard", url: "/admin/leaderboard", icon: Trophy },
      { title: "Settings", url: "/admin/settings", icon: Settings },
    ],
  },
];

function AdminSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  return (
    <Sidebar collapsible="icon" className="border-r border-primary/20 bg-card/40">
      <SidebarHeader className="p-4 border-b border-border/40">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Brain-O-HackManager" className="h-8 w-8 rounded-lg object-contain shrink-0" />
          {!collapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-bold gradient-text truncate">
                Brain-O-HackManager
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-primary font-semibold uppercase tracking-wider">
                <ShieldCheck className="h-3 w-3" /> Admin Console
              </span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {adminNavGroups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className="text-muted-foreground/60 uppercase text-[10px] tracking-widest">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        end={item.end}
                        className="hover:bg-accent/60 transition-colors rounded-xl"
                        activeClassName="bg-primary/15 text-primary font-medium border border-primary/20"
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-4">
        {!collapsed && (
          <div className="glass-card p-3 text-center border-primary/20">
            <p className="text-[10px] text-muted-foreground">
              Brainovision Admin Suite
            </p>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}

function AdminTopbar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    toast.success("Signed out of Admin Console");
    navigate("/admin-login");
  };

  return (
    <header className="h-14 border-b border-primary/20 flex items-center justify-between px-4 bg-card/40 backdrop-blur-md sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
          <ShieldCheck className="h-3.5 w-3.5" /> Admin Dashboard
        </span>
      </div>

      <div className="flex items-center gap-2">
        <NotificationsDropdown />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="rounded-xl gap-2 text-muted-foreground hover:text-foreground">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-primary to-neon-blue flex items-center justify-center">
                <User className="h-3.5 w-3.5 text-primary-foreground" />
              </div>
              <span className="text-sm hidden sm:inline truncate max-w-[160px]">
                {user?.full_name || user?.email?.split("@")[0] || "Admin"}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 glass-card">
            <DropdownMenuItem className="text-xs text-muted-foreground" disabled>
              {user?.email}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="cursor-pointer text-destructive" onClick={handleSignOut}>
              <LogOut className="mr-2 h-4 w-4" /> Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

interface AdminLayoutProps {
  children: React.ReactNode;
}

export function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full overflow-x-clip">
        <AdminSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <AdminTopbar />
          <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 md:pb-6">
            {children}
          </main>
        </div>
        <MobileBottomNav />
      </div>
    </SidebarProvider>
  );
}
