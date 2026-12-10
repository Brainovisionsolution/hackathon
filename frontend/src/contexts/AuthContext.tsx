import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { fetchApi } from "@/integrations/api";

type AppRole = "admin" | "jury" | "student" | "organizer" | "food_distributor";

interface User {
  id: string;
  email: string;
  role: AppRole;
  full_name: string;
  approved?: number;
  organizer_code?: string;
  distributor_code?: string;
  phone?: string;
}

interface AuthContextType {
  user: User | null;
  session: { access_token: string } | null;
  role: AppRole | null;
  roleApproved: boolean;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, role: AppRole) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  adminSignIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  organizerSignIn: (email: string, organizerCode: string) => Promise<{ error: Error | null }>;
  foodDistributorSignIn: (email: string, distributorCode: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<{ access_token: string } | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [roleApproved, setRoleApproved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkUser = async () => {
      const token = localStorage.getItem("access_token");
      if (token) {
        try {
          const userData = await fetchApi("/auth/me");
          setSession({ access_token: token });
          setUser(userData);
          setRole(userData.role);
          setRoleApproved(Boolean(userData.approved) || userData.approved === 1 || userData.role !== "jury");
        } catch (e) {
          console.error("Failed to authenticate token", e);
          localStorage.removeItem("access_token");
        }
      }
      setLoading(false);
    };

    checkUser();
    // No more websocket auth subscription
  }, []);

  const signUp = async (email: string, password: string, fullName: string, requestedRole: AppRole) => {
    try {
      const { token, user: newUser } = await fetchApi("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, full_name: fullName, role: requestedRole }),
      });
      localStorage.setItem("access_token", token);
      setSession({ access_token: token });
      setUser(newUser);
      setRole(newUser.role);
      setRoleApproved(requestedRole === "student" || Boolean(newUser.approved));
      return { error: null };
    } catch (e: any) {
      return { error: e };
    }
  };

  const signInWithEndpoint = async (endpoint: string, payload: Record<string, string>) => {
    try {
      const { token, user: authUser } = await fetchApi(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      localStorage.setItem("access_token", token);
      setSession({ access_token: token });
      setUser(authUser);
      setRole(authUser.role);
      setRoleApproved(Boolean(authUser.approved) || authUser.approved === 1 || authUser.role !== "jury");
      return { error: null };
    } catch (e: any) {
      return { error: e };
    }
  };

  const signIn = (email: string, password: string) => signInWithEndpoint("/auth/login", { email, password });

  const adminSignIn = (email: string, password: string) => signInWithEndpoint("/auth/admin-login", { email, password });

  const organizerSignIn = (email: string, organizerCode: string) =>
    signInWithEndpoint("/auth/organizer-login", { email, organizer_code: organizerCode });

  const foodDistributorSignIn = (email: string, distributorCode: string) =>
    signInWithEndpoint("/auth/food-distributor-login", { email, distributor_code: distributorCode });

  const signOut = async () => {
    localStorage.removeItem("access_token");
    setUser(null);
    setSession(null);
    setRole(null);
    setRoleApproved(false);
  };

  return (
    <AuthContext.Provider value={{ user, session, role, roleApproved, loading, signUp, signIn, adminSignIn, organizerSignIn, foodDistributorSignIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
