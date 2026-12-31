/**
 * Next runs this once, as the pages' server starts. Not in development: there
 * the page's own refresh is a live connection.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { onlyPages } = await import("@/lib/onlyPages");
    onlyPages();
  }
}
