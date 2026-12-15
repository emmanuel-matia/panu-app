/** Pont vers l'application Android (PanuIntegrityPlugin). Absent dans un navigateur ou une ancienne version de l'application. */
type NativeIntegrity = { request(options: { cloudProjectNumber: string; requestHash: string }): Promise<{ token?: string }> };

export function getPlayIntegrityService(): NativeIntegrity | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown>; isPluginAvailable?: (name: string) => boolean } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  if (cap.isPluginAvailable && !cap.isPluginAvailable('PanuIntegrity')) return null;
  const plugin = cap.Plugins?.['PanuIntegrity'];
  return plugin ? (plugin as NativeIntegrity) : null;
}
