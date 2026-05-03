// Hook that resolves the per-language `GlyphRenderProfile` for any studio.
//
// Precedence:
//   1. user-set override stored in localStorage (the "Re-render with a
//      different hand" button writes here so the user can keep re-rolling
//      without touching the server)
//   2. saved profile on the studio record (future-proofing — server may
//      eventually persist a profile when a language is first created)
//   3. deterministic derivation from (languageName, scriptStyle) so legacy
//      languages that predate this system still get a stable, coherent
//      hand without any migration step
//
// The returned profile is referentially stable (memoized) for the same
// inputs so React render trees that consume it via prop don't re-render
// every time the studio query refreshes.

import { useEffect, useMemo, useState } from "react";
import {
  type GlyphRenderProfile,
  generateRenderProfile,
  deriveProfileFromLanguageName,
  isRenderProfile,
  stringSeed,
} from "@shared/glyph-profile";

interface ProfileBearingStudio {
  id?: string;
  languageName?: string;
  scriptStyle?: string;
  /** Future-proof: server may attach this. */
  renderProfile?: GlyphRenderProfile;
}

const STORAGE_KEY = "conlang-render-profile-overrides";

function readOverrideMap(): Record<string, GlyphRenderProfile> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object") return {};
    return v as Record<string, GlyphRenderProfile>;
  } catch {
    return {};
  }
}

function writeOverride(studioId: string, profile: GlyphRenderProfile | null): void {
  if (typeof window === "undefined") return;
  const map = readOverrideMap();
  if (profile === null) delete map[studioId];
  else map[studioId] = profile;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* ignored */ }
}

export function useGlyphProfile(studio: ProfileBearingStudio | undefined): GlyphRenderProfile {
  // Identity inputs — only used for the deterministic fallback path. The
  // override map is consulted via state so we can react to "Re-render"
  // button clicks without forcing the studio query to re-fetch.
  const studioId = studio?.id ?? "";
  const langName = studio?.languageName ?? "";
  const scriptStyle = studio?.scriptStyle ?? "";

  const [override, setOverride] = useState<GlyphRenderProfile | null>(() => {
    if (!studioId) return null;
    const map = readOverrideMap();
    const v = map[studioId];
    return isRenderProfile(v) ? v : null;
  });

  // If the studio identity changes, refresh the override slot.
  useEffect(() => {
    if (!studioId) { setOverride(null); return; }
    const map = readOverrideMap();
    const v = map[studioId];
    setOverride(isRenderProfile(v) ? v : null);
  }, [studioId]);

  return useMemo(() => {
    if (override) return override;
    if (studio?.renderProfile && isRenderProfile(studio.renderProfile)) return studio.renderProfile;
    if (!langName) {
      // Studio not loaded yet — fall back to a stable default profile so
      // skeletons / placeholders don't crash the renderer.
      return generateRenderProfile(0);
    }
    return deriveProfileFromLanguageName(langName, scriptStyle);
  }, [override, studio?.renderProfile, langName, scriptStyle]);
}

/**
 * Force a new profile for this studio. Pass `seed = undefined` to use the
 * current Date.now(), or pass a specific number for deterministic re-rolls
 * in tests. Pass null to clear the override and revert to the derived profile.
 */
export function rerollGlyphProfile(
  studioId: string,
  scriptStyle: string | undefined,
  seed?: number,
): GlyphRenderProfile | null {
  if (!studioId) return null;
  const seedToUse = seed ?? (Date.now() ^ stringSeed(studioId));
  const next = generateRenderProfile(seedToUse, scriptStyle);
  writeOverride(studioId, next);
  // Notify any mounted hooks via a storage event (cross-tab) AND a custom
  // event (same-tab, since storage events don't fire in the originating tab).
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("conlang-render-profile-changed", { detail: { studioId } }));
  }
  return next;
}

export function clearGlyphProfileOverride(studioId: string): void {
  if (!studioId) return;
  writeOverride(studioId, null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("conlang-render-profile-changed", { detail: { studioId } }));
  }
}

/**
 * Same as `useGlyphProfile`, but also reacts to the
 * `conlang-render-profile-changed` event so the studio re-renders glyphs
 * the moment the user clicks "Re-render with a different hand". Use this
 * variant in components that render glyphs.
 */
export function useReactiveGlyphProfile(studio: ProfileBearingStudio | undefined): GlyphRenderProfile {
  const base = useGlyphProfile(studio);
  const [tick, setTick] = useState(0);
  const studioId = studio?.id ?? "";

  useEffect(() => {
    function onChange(e: Event) {
      const ce = e as CustomEvent<{ studioId: string }>;
      if (!ce.detail || ce.detail.studioId === studioId) setTick(t => t + 1);
    }
    window.addEventListener("conlang-render-profile-changed", onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener("conlang-render-profile-changed", onChange);
      window.removeEventListener("storage", onChange);
    };
  }, [studioId]);

  return useMemo(() => {
    // Re-derive on tick changes by re-reading the override map.
    if (!studioId) return base;
    const map = readOverrideMap();
    const v = map[studioId];
    if (isRenderProfile(v)) return v;
    return base;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, studioId, tick]);
}
