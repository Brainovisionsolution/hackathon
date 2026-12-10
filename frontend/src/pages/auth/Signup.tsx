import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import logo from "@/assets/logo.png";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { PublicHeader, PUBLIC_BRAND_NAME } from "@/components/layout/PublicHeader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function Signup() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"student" | "jury">("student");
  const [loading, setLoading] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const hackathonIdParam = searchParams.get("hackathonId");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !email || !password) return toast.error("Please fill in all fields");
    if (password.length < 6) return toast.error("Password must be at least 6 characters");
    setLoading(true);
    const { error } = await signUp(email, password, fullName, role);
    if (error) {
      setLoading(false);
      toast.error(error.message);
    } else {
      if (role === "student" && hackathonIdParam) {
        try {
          await fetchApi("/join-requests", {
            method: "POST",
            body: JSON.stringify({ hackathon_id: hackathonIdParam }),
          });
          toast.success("Account created and hackathon join request sent!");
        } catch {
          toast.success("Account created successfully!");
        }
      } else if (role === 'jury') {
        toast.success("Account created! Your account is pending admin approval.");
      } else {
        toast.success("Account created successfully!");
      }
      setLoading(false);
      navigate("/");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <PublicHeader variant="auth" activeAuthPage="signup" />
      <div className="flex-1 flex items-center justify-center p-4 py-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="text-center mb-6">
            <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-14 w-14 rounded-2xl object-contain mx-auto mb-4" />
            <h1 className="text-2xl font-bold gradient-text">{PUBLIC_BRAND_NAME}</h1>
            <p className="text-muted-foreground text-sm mt-1">Create your account to compete or evaluate</p>
          </div>

          <Card className="glass-card">
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>Full Name</Label>
                  <Input placeholder="John Doe" value={fullName} onChange={(e) => setFullName(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label>Password</Label>
                  <PasswordInput placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label>Role</Label>
                  <Select value={role} onValueChange={(v) => setRole(v as "student" | "jury")}>
                    <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="glass-card">
                      <SelectItem value="student">Student</SelectItem>
                      <SelectItem value="jury">Jury (requires approval)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" disabled={loading} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
                  {loading ? "Creating account..." : "Create Account"}
                </Button>
                <div className="flex items-center justify-between text-sm text-muted-foreground pt-1">
                  <Link to="/" className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
                  </Link>
                  <span>
                    Have an account?{" "}
                    <Link to="/login" className="text-primary hover:underline">Sign in</Link>
                  </span>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
