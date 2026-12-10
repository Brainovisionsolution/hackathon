import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import logo from "@/assets/logo.png";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useState } from "react";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { PublicHeader, PUBLIC_BRAND_NAME } from "@/components/layout/PublicHeader";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return toast.error("Please enter your email");
    setLoading(true);
    try {
      await fetchApi("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      setLoading(false);
      setSent(true);
      toast.success("Password reset email sent!");
    } catch (error: any) {
      setLoading(false);
      toast.error(error.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <PublicHeader variant="auth" activeAuthPage="forgot" />
      <div className="flex-1 flex items-center justify-center p-4 py-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="text-center mb-6">
            <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-14 w-14 rounded-2xl object-contain mx-auto mb-4" />
            <h1 className="text-2xl font-bold gradient-text">{PUBLIC_BRAND_NAME}</h1>
            <p className="text-muted-foreground text-sm mt-1">Reset your password</p>
          </div>

          <Card className="glass-card">
            <CardContent className="p-6">
              {sent ? (
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">
                    We've sent a password reset link to <strong className="text-foreground">{email}</strong>. Check your inbox and click the link to reset your password.
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <Link to="/">
                      <Button variant="ghost" className="gap-2 rounded-xl">
                        <ArrowLeft className="h-4 w-4" /> Back to Home
                      </Button>
                    </Link>
                    <Link to="/login">
                      <Button variant="outline" className="gap-2 rounded-xl">
                        Back to Login
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="bg-background/50 border-border/50 rounded-xl"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl"
                  >
                    {loading ? "Sending..." : "Send Reset Link"}
                  </Button>
                  <div className="flex items-center justify-between text-sm text-muted-foreground pt-1">
                    <Link to="/" className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
                      <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
                    </Link>
                    <Link to="/login" className="text-primary hover:underline">Back to Login</Link>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
