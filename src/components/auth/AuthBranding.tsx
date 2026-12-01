"use client";
import React, { createContext, useContext, useEffect, useState } from "react";
import { brandingService } from "@/services/branding.service";
import { applyBrandColor, applyFavicon } from "@/lib/brand-theme";
import type { SignInBrandingDto } from "@/types/branding";

const SignInBrandingContext = createContext<SignInBrandingDto | null>(null);

/**
 * Loads the public organization branding (`GET /api/public/branding`) for the sign in, sign up
 * and invitation pages, and repaints the brand color and favicon there too. Until it answers,
 * or when it fails, the default look shows.
 */
export const SignInBrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBranding] = useState<SignInBrandingDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    brandingService
      .getSignInBranding()
      .then((dto) => {
        if (cancelled) return;
        setBranding(dto);
        applyBrandColor(dto.brand_color);
        applyFavicon(dto.favicon_url);
      })
      .catch(() => {
        // Cosmetic only, the default look stays.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <SignInBrandingContext.Provider value={branding}>{children}</SignInBrandingContext.Provider>;
};

/** The organization branding for the auth pages, null until it loads or when it fails. */
export const useSignInBranding = () => useContext(SignInBrandingContext);
