// Next calls register() once per server instance, in every runtime, and waits for it before serving.
export async function register() {
  // Written as one block so the edge build drops the import: the background check needs Node.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBackground } = await import("./lib/background/start");
    await startBackground();
  }
}
