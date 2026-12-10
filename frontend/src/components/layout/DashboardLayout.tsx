import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { TopNavbar } from "@/components/layout/TopNavbar";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { useAuth } from "@/contexts/AuthContext";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const { role } = useAuth();

  if (role === "admin") {
    return <AdminLayout>{children}</AdminLayout>;
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full overflow-x-clip">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <TopNavbar />
          <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 md:pb-6">
            {children}
          </main>
        </div>
        <MobileBottomNav />
      </div>
    </SidebarProvider>
  );
}
