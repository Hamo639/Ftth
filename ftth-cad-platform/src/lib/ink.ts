import { useTheme } from "next-themes";

/** Colours drawn straight into SVG (map, charts), where Tailwind classes do not reach. */
export interface Ink {
  surface: string; // what white was: marker halos, X-Box fill
  ground: string; // building outlines not yet coloured
  edge: string;
  text: string;
  label: string; // box names
  idLabel: string; // building ids
  grid: string;
  axis: string;
}

export const LIGHT_INK: Ink = {
  surface: "#ffffff",
  ground: "#f1f5f9",
  edge: "#cbd5e1",
  text: "#0f172a",
  label: "#334155",
  idLabel: "#b91c1c",
  grid: "#e2e8f0",
  axis: "#94a3b8",
};

export const DARK_INK: Ink = {
  surface: "#0f172a",
  ground: "#1e293b",
  edge: "#475569",
  text: "#f8fafc",
  label: "#cbd5e1",
  idLabel: "#fca5a5",
  grid: "#1e293b",
  axis: "#64748b",
};

export function useInk(): Ink {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "dark" ? DARK_INK : LIGHT_INK;
}
