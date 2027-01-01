// What the theme changes outside the stylesheets. Client-safe.
export type Theme = "dark" | "light";

/** The browser's own bar: `--background` of styles/colors_and_type.css in each theme. */
export const THEME_COLORS: Record<Theme, string> = { dark: "#0b1326", light: "#f8fafb" };

/** Puts the theme on <html> and in the one `theme-color` tag, which THEME_SCRIPT adds. */
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  let tag = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!tag) {
    tag = document.head.appendChild(document.createElement("meta"));
    tag.name = "theme-color";
  }
  tag.content = THEME_COLORS[theme];
}

/**
 * Runs in <head> before the first paint. The tag is made here and not rendered by React or
 * Next, which would put the dark colour back or add a second tag.
 */
export const THEME_SCRIPT = `(function(){var l=false;try{l=localStorage.getItem("aerie.theme")==="light";document.documentElement.classList.toggle("dark",!l)}catch(e){}var m=document.createElement("meta");m.name="theme-color";m.content=l?"${THEME_COLORS.light}":"${THEME_COLORS.dark}";document.head.appendChild(m)})()`;
