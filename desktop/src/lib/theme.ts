// Color themes – the same palettes as the iPhone/Mac app (Settings → Design).
export interface Palette {
  name: string;
  dark: boolean;
  bg: string; surface: string; raised: string; fg: string; muted: string; dim: string; border: string; accent: string;
  red: string; green: string; yellow: string; orange: string; purple: string; cyan: string; pink: string; blue: string;
  /** Exact CSS values (Hollr Next) that replace the derived ones in apply(); hex fields above stay for xterm/mixing. */
  css?: Record<string, string>;
}

// Recto design system hollr-next / hollr-next-light (theme.css): the values the derivation can't produce.
const NEXT_DARK: Record<string, string> = {
  side: "#0f1015", elevated: "#21222b", border: "rgb(255 255 255 / 7%)", "border-strong": "rgb(255 255 255 / 13%)",
  "accent-soft": "rgb(142 162 255 / 15%)", "on-accent": "#0a0b0f", wash: "rgb(238 239 243 / 5%)",
  scrim: "rgb(5 6 10 / 60%)", "term-bg": "#06070a", dim: "#6e7380",
  "glow-working": "0 0 0 1px rgb(180 140 255 / 35%), 0 0 24px rgb(180 140 255 / 18%)",
  "glow-waiting": "0 0 0 1px rgb(255 181 71 / 40%), 0 0 24px rgb(255 181 71 / 16%)",
  "glow-live": "0 0 0 1px rgb(70 220 155 / 40%), 0 0 32px rgb(70 220 155 / 22%)",
};
const NEXT_LIGHT: Record<string, string> = {
  side: "#f3f4f7", elevated: "#ffffff", border: "rgb(22 24 29 / 8%)", "border-strong": "rgb(22 24 29 / 14%)",
  "accent-soft": "rgb(79 99 240 / 10%)", "on-accent": "#ffffff", wash: "rgb(22 24 29 / 4%)",
  scrim: "rgb(22 24 29 / 26%)", "term-bg": "#f4f5f8", dim: "#858b97",
  "glow-working": "0 0 0 1px rgb(124 77 219 / 30%), 0 0 20px rgb(124 77 219 / 12%)",
  "glow-waiting": "0 0 0 1px rgb(194 94 0 / 35%), 0 0 20px rgb(194 94 0 / 12%)",
  "glow-live": "0 0 0 1px rgb(19 138 82 / 35%), 0 0 24px rgb(19 138 82 / 14%)",
};

const p = (name: string, dark: boolean, c: string): Palette => {
  const [bg, surface, raised, fg, muted, dim, border, accent, red, green, yellow, orange, purple, cyan, pink, blue] =
    c.split(" ").map((h) => `#${h}`);
  return { name, dark, bg, surface, raised, fg, muted, dim, border, accent, red, green, yellow, orange, purple, cyan, pink, blue } as Palette;
};

export const DARK: Palette[] = [
  {
    ...p("Hollr", true, "0A0B0F 15161D 1B1C24 EEEFF3 A0A4AE 6E7380 26272D 8EA2FF FF5D6C 46DC9B F2CC3D FFB547 B48CFF 5FD8C8 F58CCB 62B0FF"),
    css: NEXT_DARK,
  },
  p("Moshi", true, "1E1F26 2A2B33 24252C E6E6EA 9A9BA5 6C6E78 3A3B44 A98BF5 E5737F 6CCB8C E3C46B E39A4C B48CF2 5ED3C1 E05CA8 7FA3F5"),
  p("Dracula", true, "282A36 343746 2F3240 F8F8F2 A0A4C0 6272A4 44475A BD93F9 FF5555 50FA7B F1FA8C FFB86C BD93F9 8BE9FD FF79C6 8BE9FD"),
  p("Nord", true, "2E3440 3B4252 353C4A ECEFF4 A3ABBA 6B7385 4C566A 88C0D0 BF616A A3BE8C EBCB8B D08770 B48EAD 8FBCBB B48EAD 81A1C1"),
  p("Solarized Dark", true, "002B36 073642 04313C EEE8D5 93A1A1 657B83 0E4A57 268BD2 DC322F 859900 B58900 CB4B16 6C71C4 2AA198 D33682 268BD2"),
  p("Gruvbox", true, "282828 3C3836 32302F EBDBB2 A89984 7C6F64 504945 83A598 FB4934 B8BB26 FABD2F FE8019 D3869B 8EC07C D3869B 83A598"),
  p("Catppuccin Mocha", true, "1E1E2E 313244 181825 CDD6F4 A6ADC8 6C7086 45475A CBA6F7 F38BA8 A6E3A1 F9E2AF FAB387 CBA6F7 94E2D5 F5C2E7 89B4FA"),
];
export const LIGHT: Palette[] = [
  {
    ...p("Hollr Hell", false, "FBFBFD FFFFFF F6F7F9 16181D 5B6270 858B97 E8E8EA 4F63F0 D92D3F 138A52 A57800 C25E00 7C4DDB 0F7F78 C2378A 1F6FD1"),
    css: NEXT_LIGHT,
  },
  p("Solarized Light", false, "FDF6E3 EEE8D5 F5EFDC 073642 586E75 93A1A1 D9D2BF 268BD2 DC322F 859900 B58900 CB4B16 6C71C4 2AA198 D33682 268BD2"),
  p("Catppuccin Latte", false, "EFF1F5 E6E9EF DCE0E8 4C4F69 6C6F85 9CA0B0 CCD0DA 8839EF D20F39 40A02B DF8E1D FE640B 8839EF 179299 EA76CB 1E66F5"),
  p("GitHub Light", false, "FFFFFF F6F8FA F0F2F5 1F2328 59636E 8C959F D0D7DE 0969DA CF222E 1A7F37 9A6700 BC4C00 8250DF 1B7C83 BF3989 0969DA"),
];
export const ALL = [...DARK, ...LIGHT];
export const named = (name: string) => ALL.find((x) => x.name === name);

/** Five preview dots like in the picker: background, text, red, green, blue. */
export const preview = (x: Palette) => [x.bg, x.fg, x.red, x.green, x.blue];

/** Writes the palette into the CSS variables used everywhere (app.css). */
export function apply(x: Palette) {
  const s = document.documentElement.style;
  const set = (k: string, v: string) => s.setProperty(`--${k}`, v);
  set("bg", x.bg);
  set("side", x.dark ? mix(x.bg, x.surface, 0.5) : x.surface);
  set("card", x.surface);
  set("raised", x.raised);
  set("fg", x.fg);
  set("muted", x.muted);
  // dim text a bit closer to muted than the palettes have it: hints, times and shortcuts stay readable
  set("dim", mix(x.dim, x.muted, 0.6));
  set("border", x.border);
  set("accent", x.accent);
  for (const k of ["red", "green", "yellow", "orange", "purple", "cyan", "pink", "blue"] as const) set(k, x[k]);
  // Hollr Next variables, derived for every palette; the Hollr palettes override them with the exact Recto values
  const rgb = (h: string, a: number) => `rgb(${[0, 1, 2].map((i) => Number.parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)).join(" ")} / ${a}%)`;
  set("elevated", x.dark ? mix(x.raised, x.fg, 0.04) : mix(x.surface, "#ffffff", 0.6));
  set("border-strong", mix(x.border, x.fg, 0.18));
  set("accent-soft", rgb(x.accent, x.dark ? 15 : 10));
  set("on-accent", x.dark ? x.bg : "#ffffff");
  set("wash", rgb(x.fg, x.dark ? 5 : 4));
  set("scrim", x.dark ? "rgb(5 6 10 / 60%)" : rgb(x.fg, 26));
  set("term-bg", x.bg);
  for (const [k, v] of Object.entries(x.dark ? SHADOWS_DARK : SHADOWS_LIGHT)) set(k, v);
  set("glow-working", glow(rgb, x.purple, x.dark));
  set("glow-waiting", glow(rgb, x.orange, x.dark));
  set("glow-live", glow(rgb, x.green, x.dark));
  for (const [k, v] of Object.entries(x.css ?? {})) set(k, v);
  s.colorScheme = x.dark ? "dark" : "light";
  document.documentElement.dataset.theme = x.dark ? "dark" : "light";
}

/** xterm's colours for a palette: the app's background, text and accent, its colours as the 16 ANSI ones. Programs
 *  that set their own (omp's 24-bit colours) keep them. */
export function terminalTheme(x: Palette) {
  return {
    background: x.css?.["term-bg"] ?? x.bg,
    foreground: x.fg,
    cursor: x.accent,
    cursorAccent: x.bg,
    selectionBackground: mix(x.bg, x.accent, 0.35),
    // ANSI black / white swap roles on a light background: "white" text must stay readable there
    black: x.dark ? x.border : x.fg,
    brightBlack: x.dim,
    red: x.red,
    brightRed: x.red,
    green: x.green,
    brightGreen: x.green,
    yellow: x.yellow,
    brightYellow: x.orange,
    blue: x.blue,
    brightBlue: x.accent,
    magenta: x.purple,
    brightMagenta: x.pink,
    cyan: x.cyan,
    brightCyan: x.cyan,
    white: x.dark ? mix(x.fg, x.muted, 0.3) : x.muted,
    brightWhite: x.dark ? x.fg : x.border,
  };
}

const SHADOWS_DARK = {
  "shadow-card": "0 1px 0 rgb(255 255 255 / 4%) inset, 0 1px 2px rgb(0 0 0 / 30%)",
  "shadow-float": "0 1px 0 rgb(255 255 255 / 6%) inset, 0 16px 40px rgb(0 0 0 / 45%)",
  "shadow-overlay": "0 1px 0 rgb(255 255 255 / 6%) inset, 0 24px 64px rgb(0 0 0 / 55%)",
  "shadow-menu": "0 1px 0 rgb(255 255 255 / 6%) inset, 0 12px 32px rgb(0 0 0 / 45%)",
};
const SHADOWS_LIGHT = {
  "shadow-card": "0 1px 2px rgb(22 24 29 / 6%), 0 0 0 1px rgb(22 24 29 / 4%)",
  "shadow-float": "0 16px 40px rgb(22 24 29 / 12%), 0 0 0 1px rgb(22 24 29 / 5%)",
  "shadow-overlay": "0 24px 64px rgb(22 24 29 / 18%), 0 0 0 1px rgb(22 24 29 / 6%)",
  "shadow-menu": "0 12px 32px rgb(22 24 29 / 14%), 0 0 0 1px rgb(22 24 29 / 6%)",
};
const glow = (rgb: (h: string, a: number) => string, c: string, dark: boolean) =>
  dark ? `0 0 0 1px ${rgb(c, 38)}, 0 0 24px ${rgb(c, 18)}` : `0 0 0 1px ${rgb(c, 32)}, 0 0 20px ${rgb(c, 12)}`;

function mix(a: string, b: string, t: number): string {
  const n = (h: string, i: number) => Number.parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(n(a, i) * (1 - t) + n(b, i) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** One-time move to Hollr Next: the old default light palette was written into storage with every other setting,
 *  so it can't be told apart from a choice – stored settings still on it get "Hollr Hell", once. */
export function migrateLightTheme<T extends { lightTheme?: string }>(saved: T, migrated: boolean): T {
  return !migrated && saved.lightTheme === "Catppuccin Latte" ? { ...saved, lightTheme: "Hollr Hell" } : saved;
}
