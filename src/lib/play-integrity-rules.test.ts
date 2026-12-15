import { describe, expect, it } from 'vitest';

import { assessIntegrity, INTEGRITY_CATEGORIES, integrityAccessFromProbe, integrityAction, integrityLevel, integritySignals } from './play-integrity-rules';

const now = 1_800_000_000_000;
const request = { requestPackageName: 'site.panu.app', requestHash: 'defi', timestampMillis: String(now - 5_000) };
const healthy = {
  requestDetails: request,
  appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED', packageName: 'site.panu.app', versionCode: '9' },
  deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'], recentDeviceActivity: { deviceActivityLevel: 'LEVEL_1' }, deviceAttributes: { sdkVersion: 34 } },
  accountDetails: { appLicensingVerdict: 'LICENSED' },
  environmentDetails: { playProtectVerdict: 'NO_ISSUES', appAccessRiskVerdict: { appsDetected: ['KNOWN_INSTALLED', 'UNKNOWN_INSTALLED'] } },
};
const states = (raw: unknown) => {
  const r = assessIntegrity(raw, { requestHash: 'defi', now });
  if (r.outcome !== 'verified') throw new Error(r.reason);
  return { level: r.level, action: r.action, byCategory: Object.fromEntries(r.signals.map((s) => [s.category, s.state])) };
};

describe('Play Integrity', () => {
  it('exploite les sept catégories pour un téléphone sain', () => {
    const r = states(healthy);
    expect(Object.keys(r.byCategory)).toEqual([...INTEGRITY_CATEGORIES]);
    expect(Object.values(r.byCategory).every((s) => s === 'ok')).toBe(true);
    expect(r.level).toBe('trusted');
    expect(r.action).toBe('none');
  });

  it('ne pénalise ni les catégories absentes ni UNEVALUATED', () => {
    const r = states({
      requestDetails: request,
      appIntegrity: { appRecognitionVerdict: 'UNEVALUATED' },
      deviceIntegrity: { deviceRecognitionVerdict: [], recentDeviceActivity: { deviceActivityLevel: 'UNEVALUATED' } },
      accountDetails: { appLicensingVerdict: 'UNEVALUATED' },
      environmentDetails: { playProtectVerdict: 'UNEVALUATED', appAccessRiskVerdict: {} },
    });
    expect(Object.values(r.byCategory).every((s) => s === 'unevaluated')).toBe(true);
    expect(r.level).toBe('unevaluated');
    expect(r.action).toBe('none');
    expect(states({ requestDetails: request }).level).toBe('unevaluated');
  });

  it('accepte une valeur inconnue de Google sans erreur ni sanction', () => {
    const r = states({ ...healthy, environmentDetails: { playProtectVerdict: 'NOUVELLE_VALEUR' }, accountDetails: { appLicensingVerdict: 'AUTRE' } });
    expect(r.byCategory['play_protect']).toBe('unevaluated');
    expect(r.byCategory['licensing']).toBe('unevaluated');
    expect(r.level).toBe('trusted');
  });

  it('signale une version modifiée de PANU', () => {
    const r = states({ ...healthy, appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION', packageName: 'site.panu.app' } });
    expect(r.byCategory['app']).toBe('risk');
    expect(r.action).toBe('review');
  });

  it('distingue appareil modifié, appareil non certifié et émulateur', () => {
    const device = (labels: string[]) => states({ ...healthy, deviceIntegrity: { deviceRecognitionVerdict: labels } }).byCategory['device'];
    expect(device([])).toBe('risk');
    expect(device(['MEETS_BASIC_INTEGRITY'])).toBe('attention');
    expect(device(['MEETS_VIRTUAL_INTEGRITY'])).toBe('attention');
    expect(device(['MEETS_BASIC_INTEGRITY', 'MEETS_DEVICE_INTEGRITY', 'MEETS_STRONG_INTEGRITY'])).toBe('ok');
  });

  it('gradue l’activité, Play Protect et la licence', () => {
    const activity = (level: string) => states({ ...healthy, deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'], recentDeviceActivity: { deviceActivityLevel: level } } }).byCategory['activity'];
    expect([activity('LEVEL_2'), activity('LEVEL_3'), activity('LEVEL_4')]).toEqual(['ok', 'attention', 'risk']);
    const protect = (v: string) => states({ ...healthy, environmentDetails: { playProtectVerdict: v } }).byCategory['play_protect'];
    expect([protect('NO_DATA'), protect('POSSIBLE_RISK'), protect('MEDIUM_RISK'), protect('HIGH_RISK')]).toEqual(['attention', 'attention', 'attention', 'risk']);
    expect(states({ ...healthy, accountDetails: { appLicensingVerdict: 'UNLICENSED' } }).byCategory['licensing']).toBe('attention');
  });

  it('distingue capture ou contrôle par une application inconnue et par une application de Google Play', () => {
    const access = (apps: string[]) => states({ ...healthy, environmentDetails: { appAccessRiskVerdict: { appsDetected: apps } } }).byCategory['access_risk'];
    expect(access(['UNKNOWN_INSTALLED', 'UNKNOWN_OVERLAYS'])).toBe('risk');
    expect(access(['UNKNOWN_CAPTURING'])).toBe('risk');
    expect(access(['KNOWN_INSTALLED', 'KNOWN_CAPTURING'])).toBe('attention');
    expect(access(['KNOWN_CONTROLLING'])).toBe('attention');
    expect(access(['UNKNOWN_INSTALLED'])).toBe('ok');
  });

  it('refuse un jeton d’une autre application, d’un autre défi ou trop ancien', () => {
    const reason = (details: object) => { const r = assessIntegrity({ ...healthy, requestDetails: details }, { requestHash: 'defi', now }); return r.outcome === 'rejected' ? r.reason : null; };
    expect(reason({ ...request, requestPackageName: 'app.autre' })).toBe('package');
    expect(reason({ ...request, requestHash: 'rejoue' })).toBe('request');
    expect(reason({ ...request, timestampMillis: String(now - 11 * 60 * 1000) })).toBe('stale');
    expect(reason({ requestHash: 'defi' })).toBe('package');
  });

  it('ne bloque jamais : un risque demande seulement un examen', () => {
    expect(['trusted', 'attention', 'unevaluated', 'risk'].map((l) => integrityAction(l as never))).toEqual(['none', 'none', 'none', 'review']);
    expect(integrityLevel(integritySignals({}))).toBe('unevaluated');
  });

  it('lit l’état de la liaison sur la réponse de Google', () => {
    expect(integrityAccessFromProbe(400, '{"status":"INVALID_ARGUMENT"}')).toBe('ok');
    expect(integrityAccessFromProbe(403, 'SERVICE_DISABLED')).toBe('api_disabled');
    expect(integrityAccessFromProbe(403, 'PERMISSION_DENIED')).toBe('forbidden');
    expect(integrityAccessFromProbe(401, '')).toBe('key_rejected');
    expect(integrityAccessFromProbe(503, '')).toBe('unreachable');
    expect(integrityAccessFromProbe(400, 'autre')).toBe('unreachable');
  });
});
