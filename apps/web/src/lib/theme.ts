export const themeColors = { light: "#f4f6f0", dark: "#101a16" };
export const themeKey = "resumepilot-theme";
export const systemTheme = "(prefers-color-scheme: dark)";
export type ThemePreference = "light" | "system" | "dark";

export const themeInit = `(() => {
  let theme;
  try { theme = localStorage.getItem(${JSON.stringify(themeKey)}); } catch {}
  document.documentElement.dataset.theme = theme === "light" || theme === "dark"
    ? theme
    : matchMedia(${JSON.stringify(systemTheme)}).matches ? "dark" : "light";
})();`;
