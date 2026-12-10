import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, LogIn, Menu, Timer, UserPlus, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import logo from "@/assets/logo.png";

export const PUBLIC_BRAND_NAME = "BrainO HackVerse";
export const PUBLIC_BRAND_TAGLINE = "National Innovation & Hackathon Arena";

interface PublicHeaderProps {
  /** Use "landing" for full section links on LandingPage, or "auth" for Login/Signup/ForgotPassword. */
  variant?: "landing" | "auth";
  /** Optional subtitle pill / right-side emphasis when on auth pages. */
  activeAuthPage?: "login" | "signup" | "forgot";
}

export function PublicHeader({ variant = "landing", activeAuthPage }: PublicHeaderProps) {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dashboardPath =
    role === "admin"
      ? "/admin"
      : role === "organizer"
      ? "/organizer"
      : role === "food_distributor"
      ? "/food-distributor"
      : role === "jury"
      ? "/jury"
      : "/student";

  const navItems = [
    { label: "Hackathons", href: "/#hackathons" },
    { label: "How It Works", href: "/#conduct" },
    { label: "Benefits", href: "/#benefits" },
    { label: "Highlights", href: "/#specialties" },
    { label: "Gallery", href: "/#gallery" },
    { label: "Host Event", href: "/#host" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border/40 bg-background/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-9 w-9 rounded-xl object-contain" />
          <div>
            <span className="font-bold text-base gradient-text block leading-tight">
              {PUBLIC_BRAND_NAME}
            </span>
            <span className="text-[10px] text-muted-foreground tracking-wider uppercase hidden sm:block">
              {PUBLIC_BRAND_TAGLINE}
            </span>
          </div>
        </Link>

        {variant === "landing" ? (
          <nav className="hidden lg:flex items-center gap-5 text-sm text-muted-foreground">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href.replace("/", "")}
                className="hover:text-foreground transition-colors whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/timer"
              className="hover:text-primary transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              <Timer className="h-3.5 w-3.5" /> Live Timer
            </Link>
          </nav>
        ) : (
          <nav className="hidden md:flex items-center gap-5 text-sm text-muted-foreground">
            <Link to="/" className="hover:text-foreground transition-colors flex items-center gap-1.5 font-medium text-foreground">
              <ArrowLeft className="h-3.5 w-3.5 text-primary" /> Back to Home
            </Link>
            <Link to="/#hackathons" className="hover:text-foreground transition-colors">
              Explore Hackathons
            </Link>
            <Link to="/#host" className="hover:text-foreground transition-colors">
              Host at Your College
            </Link>
            <Link to="/timer" className="hover:text-primary transition-colors flex items-center gap-1">
              <Timer className="h-3.5 w-3.5" /> Live Timer
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {variant === "auth" && (
            <Link to="/" className="md:hidden">
              <Button variant="outline" size="sm" className="rounded-xl gap-1.5 border-border/50">
                <ArrowLeft className="h-3.5 w-3.5" /> Home
              </Button>
            </Link>
          )}

          {user ? (
            <Button
              onClick={() => navigate(dashboardPath)}
              size="sm"
              className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-1.5"
            >
              Go to Dashboard <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <>
              {activeAuthPage !== "login" && (
                <Link to="/login">
                  <Button variant="ghost" size="sm" className="rounded-xl gap-1.5">
                    <LogIn className="h-4 w-4" /> Login
                  </Button>
                </Link>
              )}
              {activeAuthPage !== "signup" && (
                <Link to="/signup">
                  <Button
                    size="sm"
                    className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-1.5"
                  >
                    <UserPlus className="h-4 w-4" /> Sign Up
                  </Button>
                </Link>
              )}
            </>
          )}

          {variant === "landing" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden rounded-xl"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          )}
        </div>
      </div>

      {variant === "landing" && mobileMenuOpen && (
        <div className="lg:hidden border-t border-border/40 bg-background/95 backdrop-blur-xl px-4 py-3 flex flex-wrap gap-3 text-sm">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href.replace("/", "")}
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-secondary/40 text-muted-foreground hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
          <Link
            to="/timer"
            onClick={() => setMobileMenuOpen(false)}
            className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary flex items-center gap-1"
          >
            <Timer className="h-3.5 w-3.5" /> Live Timer
          </Link>
        </div>
      )}
    </header>
  );
}
