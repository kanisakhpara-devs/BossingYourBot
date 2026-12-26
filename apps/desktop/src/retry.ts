/** Tries again after each pause (ms). GitHub sometimes times out once on school and home internet. */
export async function retry<T>(attempt: () => Promise<T>, pauses = [3000, 10_000]): Promise<T> {
  for (const pause of pauses) {
    try {
      return await attempt();
    } catch {
      await new Promise((ok) => setTimeout(ok, pause));
    }
  }
  return attempt();
}
