import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: ("admin" | "jury" | "student" | "organizer" | "food_distributor")[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, role, roleApproved, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    const isAdminOnly = allowedRoles?.length === 1 && allowedRoles[0] === "admin";
    const isOrganizerOnly = allowedRoles?.length === 1 && allowedRoles[0] === "organizer";
    const isFoodDistributorOnly = allowedRoles?.length === 1 && allowedRoles[0] === "food_distributor";
    return (
      <Navigate
        to={
          isAdminOnly
            ? "/admin-login"
            : isOrganizerOnly
            ? "/organizer-login"
            : isFoodDistributorOnly
            ? "/food-distributor-login"
            : "/login"
        }
        replace
      />
    );
  }

  if (!role) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-card p-8 text-center max-w-md">
          <h2 className="text-xl font-bold mb-2">No Role Assigned</h2>
          <p className="text-muted-foreground text-sm">Your account doesn't have a role yet. Please contact an administrator.</p>
        </div>
      </div>
    );
  }

  if (role === "jury" && !roleApproved) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-card p-8 text-center max-w-md">
          <h2 className="text-xl font-bold mb-2">Pending Approval</h2>
          <p className="text-muted-foreground text-sm">Your jury account is pending admin approval. You'll be able to access the platform once approved.</p>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    const redirectPath =
      role === "admin"
        ? "/admin"
        : role === "organizer"
        ? "/organizer"
        : role === "food_distributor"
        ? "/food-distributor"
        : role === "jury"
        ? "/jury"
        : "/student";
    return <Navigate to={redirectPath} replace />;
  }

  return <>{children}</>;
}
