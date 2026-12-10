import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import RoleRedirect from "@/pages/RoleRedirect";
import Login from "@/pages/auth/Login";
import AdminLogin from "@/pages/auth/AdminLogin";
import OrganizerLogin from "@/pages/auth/OrganizerLogin";
import FoodDistributorLogin from "@/pages/auth/FoodDistributorLogin";
import Signup from "@/pages/auth/Signup";
import * as AuthContext from "@/contexts/AuthContext";

function renderWithAuth(
  authOverrides: Partial<ReturnType<typeof AuthContext.useAuth>>,
  initialPath = "/"
) {
  vi.spyOn(AuthContext, "useAuth").mockReturnValue({
    user: null,
    session: null,
    role: null,
    roleApproved: false,
    loading: false,
    signUp: vi.fn(),
    signIn: vi.fn(),
    adminSignIn: vi.fn(),
    organizerSignIn: vi.fn(),
    foodDistributorSignIn: vi.fn(),
    signOut: vi.fn(),
    ...authOverrides,
  });

  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/admin-login" element={<AdminLogin />} />
        <Route path="/organizer-login" element={<OrganizerLogin />} />
        <Route path="/food-distributor-login" element={<FoodDistributorLogin />} />
        <Route
          path="/food-distributor"
          element={
            <ProtectedRoute allowedRoles={["food_distributor"]}>
              <div>Food Distributor Area</div>
            </ProtectedRoute>
          }
        />
        <Route
          path="/organizer"
          element={
            <ProtectedRoute allowedRoles={["organizer"]}>
              <div>Organizer Area</div>
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <div>Admin Area</div>
            </ProtectedRoute>
          }
        />
        <Route
          path="/jury"
          element={
            <ProtectedRoute allowedRoles={["jury"]}>
              <div>Jury Area</div>
            </ProtectedRoute>
          }
        />
        <Route
          path="/student"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              <div>Student Area</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("Auth routing and role guards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders public landing page at / for unauthenticated visitors", () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ hackathons: [], stats: { total_hackathons: 0, active_hackathons: 0, total_teams: 0, total_students: 0 } }),
    } as Response);
    renderWithAuth({ user: null, role: null }, "/");
    expect(screen.getAllByText(/BrainO HackVerse/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/How We Conduct National & Campus Hackathons/i)).toBeInTheDocument();
    expect(screen.getByText(/Benefits for Colleges & Students/i)).toBeInTheDocument();
    expect(screen.getByText(/Want to Conduct a Hackathon at Your College/i)).toBeInTheDocument();
  });

  it("renders sticky header and Back to Home options on Login and Signup pages", () => {
    vi.spyOn(AuthContext, "useAuth").mockReturnValue({
      user: null,
      session: null,
      role: null,
      roleApproved: false,
      loading: false,
      signUp: vi.fn(),
      signIn: vi.fn(),
      adminSignIn: vi.fn(),
      organizerSignIn: vi.fn(),
      foodDistributorSignIn: vi.fn(),
      signOut: vi.fn(),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/login"]}>
        <Login />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/Back to Home/i).length).toBeGreaterThan(0);
    unmount();

    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <Signup />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/Back to Home/i).length).toBeGreaterThan(0);
  });

  it("redirects admin from / to /admin", () => {
    renderWithAuth(
      {
        user: { id: "1", email: "admin@test.com", role: "admin", full_name: "Admin" },
        role: "admin",
        roleApproved: true,
      },
      "/"
    );
    expect(screen.getByText("Admin Area")).toBeInTheDocument();
  });

  it("blocks unapproved jury with Pending Approval screen", () => {
    renderWithAuth(
      {
        user: { id: "2", email: "jury@test.com", role: "jury", full_name: "Jury", approved: 0 },
        role: "jury",
        roleApproved: false,
      },
      "/jury"
    );
    expect(screen.getByText("Pending Approval")).toBeInTheDocument();
  });

  it("allows approved jury into /jury", () => {
    renderWithAuth(
      {
        user: { id: "2", email: "jury@test.com", role: "jury", full_name: "Jury", approved: 1 },
        role: "jury",
        roleApproved: true,
      },
      "/jury"
    );
    expect(screen.getByText("Jury Area")).toBeInTheDocument();
  });

  it("redirects student away from /admin to /student", () => {
    renderWithAuth(
      {
        user: { id: "3", email: "stu@test.com", role: "student", full_name: "Student", approved: 1 },
        role: "student",
        roleApproved: true,
      },
      "/admin"
    );
    expect(screen.getByText("Student Area")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors from /admin to hidden /admin-login portal", () => {
    renderWithAuth({ user: null, role: null }, "/admin");
    expect(screen.getByText("Admin Console Sign In")).toBeInTheDocument();
    expect(screen.getByText("Restricted Admin Portal")).toBeInTheDocument();
  });

  it("redirects authenticated admin from /admin-login to /admin", () => {
    renderWithAuth(
      {
        user: { id: "1", email: "it@brainovision.in", role: "admin", full_name: "Admin" },
        role: "admin",
        roleApproved: true,
      },
      "/admin-login"
    );
    expect(screen.getByText("Admin Area")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors from /organizer to /organizer-login", () => {
    renderWithAuth({ user: null, role: null }, "/organizer");
    expect(screen.getByText("Organizer Sign In")).toBeInTheDocument();
  });

  it("redirects organizer from / to /organizer", () => {
    renderWithAuth(
      {
        user: { id: "4", email: "org@test.com", role: "organizer", full_name: "Org", organizer_code: "MS0001" },
        role: "organizer",
        roleApproved: true,
      },
      "/"
    );
    expect(screen.getByText("Organizer Area")).toBeInTheDocument();
  });

  it("redirects unauthenticated visitors from /food-distributor to /food-distributor-login", () => {
    renderWithAuth({ user: null, role: null }, "/food-distributor");
    expect(screen.getByText("Food Distributor Sign In")).toBeInTheDocument();
  });

  it("redirects food_distributor from / to /food-distributor", () => {
    renderWithAuth(
      {
        user: { id: "5", email: "food@test.com", role: "food_distributor", full_name: "Food Staff", distributor_code: "FD0001" },
        role: "food_distributor",
        roleApproved: true,
      },
      "/"
    );
    expect(screen.getByText("Food Distributor Area")).toBeInTheDocument();
  });
});
