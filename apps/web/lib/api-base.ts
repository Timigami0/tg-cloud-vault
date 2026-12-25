/** The API's origin, without a trailing slash. Next.js fixes the variable at build time. */
export const apiBaseUrl = (value: string | undefined) =>
  (value || "http://localhost:8080").replace(/\/+$/, "");
