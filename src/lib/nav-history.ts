let lastRecordedPath: string | null = null;
let inAppNavigationCount = 0;

export function recordAppNavigation(pathname: string) {
  if (lastRecordedPath === null) {
    lastRecordedPath = pathname;
    return;
  }
  if (lastRecordedPath !== pathname) {
    lastRecordedPath = pathname;
    inAppNavigationCount += 1;
  }
}

export function hasInAppHistory(): boolean {
  return inAppNavigationCount > 0;
}
