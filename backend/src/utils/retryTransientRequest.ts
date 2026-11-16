const transientNetworkCodes = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ECONNREFUSED",
  "EAI_AGAIN"
]);

function isTransientNetworkError(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;

  while (typeof current === "object" && current !== null && !seen.has(current)) {
    seen.add(current);

    if (
      "code" in current &&
      typeof current.code === "string" &&
      transientNetworkCodes.has(current.code)
    ) {
      return true;
    }

    current = "cause" in current ? current.cause : undefined;
  }

  return false;
}

export async function retryTransientRequest<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      const status =
        typeof error === "object" && error !== null && "status" in error
          ? error.status
          : undefined;
      const canRetry =
        (typeof status === "number" && [429, 500, 503, 504].includes(status)) ||
        isTransientNetworkError(error);

      if (!canRetry || attempt >= 2) throw error;

      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}
