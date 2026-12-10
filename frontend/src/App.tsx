import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PwaManager } from "@/components/PwaManager";

// Auth pages
import Login from "./pages/auth/Login";
import AdminLogin from "./pages/auth/AdminLogin";
import OrganizerLogin from "./pages/auth/OrganizerLogin";
import FoodDistributorLogin from "./pages/auth/FoodDistributorLogin";
import Signup from "./pages/auth/Signup";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";
import RoleRedirect from "./pages/RoleRedirect";

// Student pages
import StudentDashboard from "./pages/student/StudentDashboard";
import StudentSubmissions from "./pages/student/StudentSubmissions";
import StudentTeam from "./pages/student/StudentTeam";
import JoinTeam from "./pages/student/JoinTeam";

// Jury pages
import JuryDashboard from "./pages/jury/JuryDashboard";
import JuryEvaluations from "./pages/jury/JuryEvaluations";

// Organizer & Food Distributor pages
import OrganizerDashboard from "./pages/organizer/OrganizerDashboard";
import FoodDistributorDashboard from "./pages/food/FoodDistributorDashboard";

// Admin pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminOrganizers from "./pages/admin/AdminOrganizers";
import AdminFoodTokens from "./pages/admin/AdminFoodTokens";
import AdminHackathons from "./pages/admin/AdminHackathons";
import AdminDomains from "./pages/admin/AdminDomains";
import AdminPhases from "./pages/admin/AdminPhases";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminLeaderboard from "./pages/admin/AdminLeaderboard";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminJoinRequests from "./pages/admin/AdminJoinRequests";
import AdminBulkUpload from "./pages/admin/AdminBulkUpload";
import AdminJuryAssignments from "./pages/admin/AdminJuryAssignments";
import AdminTeams from "./pages/admin/AdminTeams";
import AdminSetupWizard from "./pages/admin/AdminSetupWizard";
import StudentHackathons from "./pages/student/StudentHackathons";

// Shared pages
import Leaderboard from "./pages/Leaderboard";
import TimerPage from "./pages/TimerPage";
import LandingPage from "./pages/LandingPage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <PwaManager />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            {/* Auth */}
            <Route path="/login" element={<Login />} />
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/organizer-login" element={<OrganizerLogin />} />
            <Route path="/food-distributor-login" element={<FoodDistributorLogin />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/join/:token" element={<JoinTeam />} />
            <Route path="/timer" element={<TimerPage />} />
            <Route path="/explore" element={<LandingPage />} />

            {/* Role-based redirect / Public landing */}
            <Route path="/" element={<RoleRedirect />} />

            {/* Student */}
            <Route path="/student" element={<ProtectedRoute allowedRoles={["student"]}><StudentDashboard /></ProtectedRoute>} />
            <Route path="/student/hackathons" element={<ProtectedRoute allowedRoles={["student"]}><StudentHackathons /></ProtectedRoute>} />
            <Route path="/student/team" element={<ProtectedRoute allowedRoles={["student"]}><StudentTeam /></ProtectedRoute>} />
            <Route path="/student/submissions" element={<ProtectedRoute allowedRoles={["student"]}><StudentSubmissions /></ProtectedRoute>} />

            {/* Jury */}
            <Route path="/jury" element={<ProtectedRoute allowedRoles={["jury"]}><JuryDashboard /></ProtectedRoute>} />
            <Route path="/jury/evaluations" element={<ProtectedRoute allowedRoles={["jury"]}><JuryEvaluations /></ProtectedRoute>} />

            {/* Organizer & Food Distributor */}
            <Route path="/organizer" element={<ProtectedRoute allowedRoles={["organizer"]}><OrganizerDashboard /></ProtectedRoute>} />
            <Route path="/food-distributor" element={<ProtectedRoute allowedRoles={["food_distributor"]}><FoodDistributorDashboard /></ProtectedRoute>} />

            {/* Admin */}
            <Route path="/admin" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
            <Route path="/admin/organizers" element={<ProtectedRoute allowedRoles={["admin"]}><AdminOrganizers /></ProtectedRoute>} />
            <Route path="/admin/food-tokens" element={<ProtectedRoute allowedRoles={["admin"]}><AdminFoodTokens /></ProtectedRoute>} />
            <Route path="/admin/hackathons" element={<ProtectedRoute allowedRoles={["admin"]}><AdminHackathons /></ProtectedRoute>} />
            <Route path="/admin/setup-wizard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminSetupWizard /></ProtectedRoute>} />
            <Route path="/admin/domains" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDomains /></ProtectedRoute>} />
            <Route path="/admin/phases" element={<ProtectedRoute allowedRoles={["admin"]}><AdminPhases /></ProtectedRoute>} />
            <Route path="/admin/users" element={<ProtectedRoute allowedRoles={["admin"]}><AdminUsers /></ProtectedRoute>} />
            <Route path="/admin/leaderboard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminLeaderboard /></ProtectedRoute>} />
            <Route path="/admin/join-requests" element={<ProtectedRoute allowedRoles={["admin"]}><AdminJoinRequests /></ProtectedRoute>} />
            <Route path="/admin/teams" element={<ProtectedRoute allowedRoles={["admin"]}><AdminTeams /></ProtectedRoute>} />
            <Route path="/admin/bulk-upload" element={<ProtectedRoute allowedRoles={["admin"]}><AdminBulkUpload /></ProtectedRoute>} />
            <Route path="/admin/jury-assignments" element={<ProtectedRoute allowedRoles={["admin"]}><AdminJuryAssignments /></ProtectedRoute>} />
            <Route path="/admin/settings" element={<ProtectedRoute allowedRoles={["admin"]}><AdminSettings /></ProtectedRoute>} />

            {/* Shared */}
            <Route path="/leaderboard" element={<ProtectedRoute><Leaderboard /></ProtectedRoute>} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
