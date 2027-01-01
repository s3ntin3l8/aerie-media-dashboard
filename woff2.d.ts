/** A font imported by its URL, as the build names it (app/layout.tsx preloads the icon font). */
declare module "*.woff2" {
  const url: string;
  export default url;
}
