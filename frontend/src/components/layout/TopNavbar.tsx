import { LogOut, User } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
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

export function TopNavbar() {
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    const currentRole = role;
    await signOut();
    toast.success("Signed out");
    navigate(
      currentRole === "admin"
        ? "/admin-login"
        : currentRole === "organizer"
        ? "/organizer-login"
        : currentRole === "food_distributor"
        ? "/food-distributor-login"
        : "/login"
    );
  };

  return (
    <header className="h-14 border-b border-border/50 flex items-center justify-between px-4 bg-card/30 backdrop-blur-md sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
        <h2 className="text-sm font-medium text-muted-foreground hidden sm:block">
          {role === "admin"
            ? "Admin"
            : role === "organizer"
            ? "Organizer"
            : role === "food_distributor"
            ? "Food Distributor"
            : role === "jury"
            ? "Jury"
            : "Student"}{" "}
          Dashboard
        </h2>
      </div>

      <div className="flex items-center gap-2">
        <NotificationsDropdown />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="rounded-xl gap-2 text-muted-foreground hover:text-foreground">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-primary to-neon-blue flex items-center justify-center">
                <User className="h-3.5 w-3.5 text-primary-foreground" />
              </div>
              <span className="text-sm hidden sm:inline truncate max-w-[120px]">
                {user?.email?.split("@")[0] || "User"}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 glass-card">
            <DropdownMenuItem className="cursor-pointer text-xs text-muted-foreground" disabled>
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
