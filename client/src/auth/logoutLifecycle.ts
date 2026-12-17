export async function logoutAndClear(
  requestLogout: () => Promise<unknown>,
  clearLocalSession: () => void,
): Promise<boolean> {
  clearLocalSession();
  try {
    await requestLogout();
    return true;
  } catch {
    return false;
  } finally {
    clearLocalSession();
  }
}
