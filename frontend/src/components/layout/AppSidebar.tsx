import {
  LayoutDashboard,
  FileText,
  Trophy,
  Users,
  Settings,
  ClipboardCheck,
  Timer,
  FolderKanban,
  
  Zap,
  UserPlus,
  UserCheck,
  Upload,
  Wand2,
  UtensilsCrossed,
  QrCode,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import {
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
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import logo from "@/assets/logo.png";

const studentLinks = [
  { title: "Dashboard", url: "/student", icon: LayoutDashboard },
  { title: "Hackathons", url: "/student/hackathons", icon: Zap },
  { title: "My Team", url: "/student/team", icon: Users },
  { title: "Submissions", url: "/student/submissions", icon: FileText },
  { title: "Leaderboard", url: "/leaderboard", icon: Trophy },
];

const juryLinks = [
  { title: "Dashboard", url: "/jury", icon: LayoutDashboard },
  { title: "Evaluations", url: "/jury/evaluations", icon: ClipboardCheck },
  { title: "Leaderboard", url: "/leaderboard", icon: Trophy },
];

const organizerLinks = [
  { title: "Team Check-In", url: "/organizer", icon: ClipboardCheck },
];

const foodDistributorLinks = [
  { title: "Food QR Scanner", url: "/food-distributor", icon: QrCode },
];

const adminLinks = [
  { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
  { title: "Hackathons", url: "/admin/hackathons", icon: Zap },
  { title: "Setup Wizard", url: "/admin/setup-wizard", icon: Wand2 },
  { title: "Domains", url: "/admin/domains", icon: FolderKanban },
  { title: "Phases", url: "/admin/phases", icon: Timer },
  { title: "Users", url: "/admin/users", icon: Users },
  { title: "Organizers", url: "/admin/organizers", icon: UserCheck },
  { title: "Food Tokens & QR", url: "/admin/food-tokens", icon: UtensilsCrossed },
  { title: "Teams & Participants", url: "/admin/teams", icon: Users },
  { title: "Join Requests", url: "/admin/join-requests", icon: UserPlus },
  { title: "Bulk Upload", url: "/admin/bulk-upload", icon: Upload },
  { title: "Jury Assignments", url: "/admin/jury-assignments", icon: ClipboardCheck },
  { title: "Leaderboard", url: "/admin/leaderboard", icon: Trophy },
  { title: "Settings", url: "/admin/settings", icon: Settings },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { role } = useAuth();

  const links =
    role === "admin"
      ? adminLinks
      : role === "organizer"
      ? organizerLinks
      : role === "food_distributor"
      ? foodDistributorLinks
      : role === "jury"
      ? juryLinks
      : studentLinks;

  return (
    <Sidebar collapsible="icon" className="border-r border-border/50">
      <SidebarHeader className="p-4">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Brain O Vision logo" className="h-8 w-8 rounded-lg object-contain shrink-0" />
          {!collapsed && (
            <div className="flex flex-col">
              <span className="text-sm font-bold gradient-text">
                {role === "admin" ? "Brain-O-HackManager" : "BrainO HackVerse"}
              </span>
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                {role || "loading"}
              </span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-muted-foreground/60 uppercase text-[10px] tracking-widest">
            Navigation
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {links.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild>
                    <NavLink
                      to={item.url}
                      end={item.url === "/student" || item.url === "/jury" || item.url === "/admin" || item.url === "/organizer" || item.url === "/food-distributor"}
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
      </SidebarContent>

      <SidebarFooter className="p-4">
        {!collapsed && (
          <div className="glass-card p-3 text-center">
            <p className="text-[10px] text-muted-foreground">
              Powered by Brain-O-HackManager
            </p>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
