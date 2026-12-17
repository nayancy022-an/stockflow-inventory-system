export function createRefreshCoordinator<T>(
  operation: () => Promise<T>,
  onFailure: () => void,
) {
  let pending: Promise<T> | null = null;
  let enabled = true;

  return {
    refresh(): Promise<T> {
      if (!enabled) return Promise.reject(new Error('Session refresh is disabled'));
      if (!pending) {
        pending = Promise.resolve()
          .then(operation)
          .catch((error: unknown) => {
            enabled = false;
            onFailure();
            throw error;
          })
          .finally(() => {
            pending = null;
          });
      }
      return pending;
    },
    block() {
      enabled = false;
    },
    allow() {
      enabled = true;
    },
    async waitForPending(): Promise<void> {
      const current = pending;
      if (current) await current.then(() => undefined, () => undefined);
    },
  };
}
