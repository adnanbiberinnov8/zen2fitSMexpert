import { useQuery } from "@tanstack/react-query";

interface BrandbookColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  success: string;
  warning: string;
  error: string;
}

/**
 * Fetches the active brandbook and applies its colors as CSS custom properties on :root.
 * This makes Tailwind classes like bg-primary, text-primary automatically use brand colors.
 */
export function useBrandTheme() {
  useQuery({
    queryKey: ["/api/brandbook"],
    queryFn: async () => {
      const res = await fetch("/api/brandbook");
      if (!res.ok) return null;
      const json = await res.json();
      return json?.data ?? null;
    },
    staleTime: 60_000,
    select(brandbook) {
      if (!brandbook?.colors) return null;
      const colors = brandbook.colors as BrandbookColors;
      const root = document.documentElement;

      // Map brandbook colors to CSS custom properties
      if (colors.primary) {
        root.style.setProperty("--primary", colors.primary);
        root.style.setProperty("--ring", colors.primary);
        root.style.setProperty("--sidebar-accent", colors.primary);
        root.style.setProperty("--popover-foreground", colors.primary);
        root.style.setProperty("--card-foreground", colors.primary);
        root.style.setProperty("--accent-foreground", colors.primary);
      }
      if (colors.secondary) {
        root.style.setProperty("--primary-light", colors.secondary);
      }
      if (colors.success) {
        root.style.setProperty("--success", colors.success);
      }
      if (colors.warning) {
        root.style.setProperty("--warning", colors.warning);
      }
      if (colors.error) {
        root.style.setProperty("--error", colors.error);
        root.style.setProperty("--destructive", colors.error);
      }

      return colors;
    },
  });
}
