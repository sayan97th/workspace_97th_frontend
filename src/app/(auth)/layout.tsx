import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import { SignInBrandingProvider } from "@/components/auth/AuthBranding";
import AuthBackdrop from "@/components/auth/backdrop/AuthBackdrop";
import { ThemeProvider } from "@/context/ThemeContext";
import React from "react";
import "@/components/auth/auth.css";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider>
      {/* Brand color and sign in copy come from Administration > Organization. */}
      <SignInBrandingProvider>
        {/* One centered card on the brand stage, the picture the sign in intro ends on. */}
        <div className="auth-shell">
          <AuthBackdrop />

          <main className="auth-shell__main">{children}</main>

          <div className="auth-shell__theme-toggle">
            <ThemeTogglerTwo className="auth-shell__theme-button" />
          </div>
        </div>
      </SignInBrandingProvider>
    </ThemeProvider>
  );
}
