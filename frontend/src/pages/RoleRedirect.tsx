import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import LandingPage from "./LandingPage";

export default function RoleRedirect() {
  const { user, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return <LandingPage />;

  switch (role) {
    case "admin":
      return <Navigate to="/admin" replace />;
    case "organizer":
      return <Navigate to="/organizer" replace />;
    case "food_distributor":
      return <Navigate to="/food-distributor" replace />;
    case "jury":
      return <Navigate to="/jury" replace />;
    case "student":
      return <Navigate to="/student" replace />;
    default:
      return <LandingPage />;
  }
}
