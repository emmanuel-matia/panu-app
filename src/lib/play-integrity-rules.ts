import { z } from 'zod';

import { PANU_ANDROID_PACKAGE } from './play-billing-rules';

/** Projet Google Cloud lié à PANU dans Play Console (le même que celui des notifications). */
export const PLAY_INTEGRITY_PROJECT_NUMBER = '1067940457721';
/** Un jeton plus ancien n'est plus une preuve de l'état actuel du téléphone. */
export const INTEGRITY_MAX_AGE_MS = 10 * 60 * 1000;
/** Un seul contrôle réussi par compte et par période, pour rester loin du quota quotidien de Google. */
export const INTEGRITY_RECHECK_MS = 6 * 60 * 60 * 1000;
export const INTEGRITY_MAX_CHALLENGES_PER_HOUR = 6;
const MIN_SDK = 26;

/**
 * Réponse déchiffrée par Google. Tout est facultatif et les valeurs sont de simples textes :
 * une catégorie absente ou une valeur inconnue ne doit jamais faire échouer la lecture.
 */
export const integrityPayloadSchema = z.object({
  requestDetails: z.object({
    requestPackageName: z.string().optional(),
    requestHash: z.string().optional(),
    nonce: z.string().optional(),
    timestampMillis: z.union([z.string(), z.number()]).optional(),
  }).optional(),
  appIntegrity: z.object({
    appRecognitionVerdict: z.string().optional(),
    packageName: z.string().optional(),
    certificateSha256Digest: z.array(z.string()).optional(),
    versionCode: z.union([z.string(), z.number()]).optional(),
  }).optional(),
  deviceIntegrity: z.object({
    deviceRecognitionVerdict: z.array(z.string()).optional(),
    recentDeviceActivity: z.object({ deviceActivityLevel: z.string().optional() }).optional(),
    deviceAttributes: z.object({ sdkVersion: z.union([z.string(), z.number()]).optional() }).optional(),
  }).optional(),
  accountDetails: z.object({ appLicensingVerdict: z.string().optional() }).optional(),
  environmentDetails: z.object({
    playProtectVerdict: z.string().optional(),
    appAccessRiskVerdict: z.object({ appsDetected: z.array(z.string()).optional() }).optional(),
  }).optional(),
});
export type IntegrityPayload = z.infer<typeof integrityPayloadSchema>;

/** Les sept catégories activées dans Play Console. */
export const INTEGRITY_CATEGORIES = ['app', 'device', 'licensing', 'activity', 'attributes', 'play_protect', 'access_risk'] as const;
export type IntegrityCategory = (typeof INTEGRITY_CATEGORIES)[number];
export const INTEGRITY_CATEGORY_LABELS: Record<IntegrityCategory, string> = {
  app: 'Intégrité de l’application',
  device: 'Intégrité de l’appareil',
  licensing: 'Licence Google Play',
  activity: 'Activité récente de l’appareil',
  attributes: 'Attributs de l’appareil',
  play_protect: 'Play Protect',
  access_risk: 'Risque d’accès à l’application',
};
export type IntegrityState = 'ok' | 'attention' | 'risk' | 'unevaluated';
export const INTEGRITY_STATE_LABELS: Record<IntegrityState, string> = { ok: 'Conforme', attention: 'À surveiller', risk: 'Risque', unevaluated: 'Non évalué' };
export type IntegritySignal = { category: IntegrityCategory; state: IntegrityState; detail: string };
export type IntegrityLevel = 'trusted' | 'attention' | 'risk' | 'unevaluated';
export const INTEGRITY_LEVEL_LABELS: Record<IntegrityLevel, string> = { trusted: 'Fiable', attention: 'À surveiller', risk: 'Risque', unevaluated: 'Non évalué' };

const unevaluated = (value: string | undefined) => !value || value === 'UNEVALUATED' || value.endsWith('UNSPECIFIED');
const signal = (category: IntegrityCategory, state: IntegrityState, detail: string): IntegritySignal => ({ category, state, detail });

function appSignal(p: IntegrityPayload): IntegritySignal {
  const verdict = p.appIntegrity?.appRecognitionVerdict;
  if (unevaluated(verdict)) return signal('app', 'unevaluated', 'Google n’a pas évalué l’application.');
  if (p.appIntegrity?.packageName && p.appIntegrity.packageName !== PANU_ANDROID_PACKAGE) return signal('app', 'risk', 'L’application installée n’est pas PANU.');
  if (verdict === 'PLAY_RECOGNIZED') return signal('app', 'ok', 'Version de PANU reconnue par Google Play.');
  if (verdict === 'UNRECOGNIZED_VERSION') return signal('app', 'risk', 'Version de PANU modifiée ou non distribuée par Google Play.');
  return signal('app', 'unevaluated', 'Réponse inconnue de Google.');
}

function deviceSignal(p: IntegrityPayload): IntegritySignal {
  const labels = p.deviceIntegrity?.deviceRecognitionVerdict;
  if (!labels) return signal('device', 'unevaluated', 'Google n’a pas évalué l’appareil.');
  if (labels.includes('MEETS_DEVICE_INTEGRITY') || labels.includes('MEETS_STRONG_INTEGRITY')) return signal('device', 'ok', 'Appareil Android authentique.');
  if (labels.includes('MEETS_VIRTUAL_INTEGRITY')) return signal('device', 'attention', 'Émulateur Android reconnu par Google.');
  if (labels.includes('MEETS_BASIC_INTEGRITY')) return signal('device', 'attention', 'Appareil non certifié ou déverrouillé, sans signe d’attaque.');
  // Sans évaluation de l'application, Google ne renseigne pas non plus l'appareil : ce n'est pas un indice de fraude.
  if (unevaluated(p.appIntegrity?.appRecognitionVerdict)) return signal('device', 'unevaluated', 'Google n’a pas évalué l’appareil.');
  return signal('device', 'risk', 'Appareil modifié (accès administrateur, émulateur non reconnu ou système altéré).');
}

function licensingSignal(p: IntegrityPayload): IntegritySignal {
  const verdict = p.accountDetails?.appLicensingVerdict;
  if (unevaluated(verdict)) return signal('licensing', 'unevaluated', 'Licence non évaluée.');
  if (verdict === 'LICENSED') return signal('licensing', 'ok', 'PANU installée depuis Google Play par ce compte Google.');
  if (verdict === 'UNLICENSED') return signal('licensing', 'attention', 'PANU n’a pas été installée depuis Google Play par ce compte Google.');
  return signal('licensing', 'unevaluated', 'Réponse inconnue de Google.');
}

function activitySignal(p: IntegrityPayload): IntegritySignal {
  const level = p.deviceIntegrity?.recentDeviceActivity?.deviceActivityLevel;
  if (unevaluated(level)) return signal('activity', 'unevaluated', 'Activité récente non évaluée.');
  if (level === 'LEVEL_1' || level === 'LEVEL_2') return signal('activity', 'ok', 'Nombre de demandes habituel pour un appareil.');
  if (level === 'LEVEL_3') return signal('activity', 'attention', 'Nombre de demandes élevé sur cet appareil dans la dernière heure.');
  if (level === 'LEVEL_4') return signal('activity', 'risk', 'Nombre de demandes anormalement élevé sur cet appareil dans la dernière heure.');
  return signal('activity', 'unevaluated', 'Réponse inconnue de Google.');
}

function attributesSignal(p: IntegrityPayload): IntegritySignal {
  const sdk = integritySdkVersion(p);
  if (sdk === null) return signal('attributes', 'unevaluated', 'Version d’Android non communiquée.');
  if (sdk < MIN_SDK) return signal('attributes', 'attention', `Version d’Android déclarée (${sdk}) inférieure à celle exigée par PANU.`);
  return signal('attributes', 'ok', `Android niveau ${sdk}.`);
}

function playProtectSignal(p: IntegrityPayload): IntegritySignal {
  const verdict = p.environmentDetails?.playProtectVerdict;
  if (unevaluated(verdict)) return signal('play_protect', 'unevaluated', 'Play Protect non évalué.');
  if (verdict === 'NO_ISSUES') return signal('play_protect', 'ok', 'Play Protect actif, aucune application dangereuse.');
  if (verdict === 'NO_DATA') return signal('play_protect', 'attention', 'Play Protect désactivé ou sans analyse récente.');
  if (verdict === 'POSSIBLE_RISK') return signal('play_protect', 'attention', 'Play Protect désactivé.');
  if (verdict === 'MEDIUM_RISK') return signal('play_protect', 'attention', 'Application potentiellement indésirable installée.');
  if (verdict === 'HIGH_RISK') return signal('play_protect', 'risk', 'Application dangereuse installée sur l’appareil.');
  return signal('play_protect', 'unevaluated', 'Réponse inconnue de Google.');
}

function accessRiskSignal(p: IntegrityPayload): IntegritySignal {
  const apps = p.environmentDetails?.appAccessRiskVerdict?.appsDetected;
  if (!apps || apps.length === 0) return signal('access_risk', 'unevaluated', 'Risque d’accès non évalué.');
  const describe = (prefix: 'UNKNOWN' | 'KNOWN') => [
    apps.includes(`${prefix}_CAPTURING`) ? 'capture d’écran' : null,
    apps.includes(`${prefix}_CONTROLLING`) ? 'contrôle de l’appareil' : null,
    apps.includes(`${prefix}_OVERLAYS`) ? 'superposition' : null,
  ].filter((x): x is string => x !== null);
  const unknown = describe('UNKNOWN');
  if (unknown.length) return signal('access_risk', 'risk', `Application d’origine inconnue active : ${unknown.join(', ')}.`);
  const known = describe('KNOWN');
  if (known.length) return signal('access_risk', 'attention', `Application de Google Play active : ${known.join(', ')}.`);
  return signal('access_risk', 'ok', 'Aucune capture, superposition ni prise de contrôle en cours.');
}

export function integritySdkVersion(p: IntegrityPayload): number | null {
  const raw = p.deviceIntegrity?.deviceAttributes?.sdkVersion;
  const sdk = typeof raw === 'number' ? raw : raw ? Number(raw) : NaN;
  return Number.isInteger(sdk) && sdk > 0 && sdk < 1000 ? sdk : null;
}

export type IntegrityRejection = 'package' | 'request' | 'stale';
export const INTEGRITY_REJECTION_LABELS: Record<IntegrityRejection, string> = {
  package: 'Jeton émis pour une autre application que PANU.',
  request: 'Jeton qui ne correspond pas à la demande du serveur PANU.',
  stale: 'Jeton trop ancien.',
};

/** Le jeton ne vaut preuve que s'il a été émis pour PANU, pour ce défi précis, et tout récemment. */
export function integrityRejection(p: IntegrityPayload, expected: { requestHash: string; now: number }): IntegrityRejection | null {
  const d = p.requestDetails;
  if (d?.requestPackageName !== PANU_ANDROID_PACKAGE) return 'package';
  if (!expected.requestHash || (d.requestHash ?? d.nonce) !== expected.requestHash) return 'request';
  const at = Number(d.timestampMillis);
  if (!Number.isFinite(at) || Math.abs(expected.now - at) > INTEGRITY_MAX_AGE_MS) return 'stale';
  return null;
}

/** Une ligne par catégorie, toujours les sept, dans le même ordre. */
export function integritySignals(p: IntegrityPayload): IntegritySignal[] {
  return [appSignal(p), deviceSignal(p), licensingSignal(p), activitySignal(p), attributesSignal(p), playProtectSignal(p), accessRiskSignal(p)];
}

/** Une catégorie absente ou non évaluée ne dégrade jamais le niveau. */
export function integrityLevel(signals: readonly IntegritySignal[]): IntegrityLevel {
  if (signals.some((s) => s.state === 'risk')) return 'risk';
  if (signals.some((s) => s.state === 'attention')) return 'attention';
  return signals.some((s) => s.state === 'ok' && (s.category === 'app' || s.category === 'device')) ? 'trusted' : 'unevaluated';
}

/**
 * Conséquence d'un verdict. Aucun niveau ne bloque un compte : un risque est seulement signalé au fondateur,
 * qui décide lui-même (suspension depuis « Tous les comptes »).
 */
export type IntegrityAction = 'none' | 'review';
export function integrityAction(level: IntegrityLevel): IntegrityAction {
  return level === 'risk' ? 'review' : 'none';
}

export function assessIntegrity(raw: unknown, expected: { requestHash: string; now: number }):
  | { outcome: 'rejected'; reason: IntegrityRejection }
  | { outcome: 'verified'; level: IntegrityLevel; action: IntegrityAction; signals: IntegritySignal[]; versionCode: string | null; sdkVersion: number | null } {
  const p = integrityPayloadSchema.parse(raw);
  const reason = integrityRejection(p, expected);
  if (reason) return { outcome: 'rejected', reason };
  const signals = integritySignals(p);
  const level = integrityLevel(signals);
  const version = p.appIntegrity?.versionCode;
  return { outcome: 'verified', level, action: integrityAction(level), signals, versionCode: version === undefined ? null : String(version), sdkVersion: integritySdkVersion(p) };
}

/** État de la liaison entre le serveur PANU et l'API Play Integrity, lu sur la réponse réelle de Google. */
export type IntegrityAccessState = 'ok' | 'missing' | 'invalid' | 'key_rejected' | 'api_disabled' | 'forbidden' | 'unreachable';
export const INTEGRITY_ACCESS_TEXT: Record<IntegrityAccessState, string> = {
  ok: 'Google accepte les demandes de vérification du serveur PANU.',
  missing: 'Aucune clé de compte de service n’est enregistrée.',
  invalid: 'La clé de compte de service enregistrée est illisible.',
  key_rejected: 'Google refuse la clé de compte de service.',
  api_disabled: 'L’API « Play Integrity API » n’est pas activée dans le projet Google Cloud.',
  forbidden: 'Le compte de service n’est pas autorisé à vérifier les jetons de PANU.',
  unreachable: 'Google est momentanément injoignable.',
};
/** Un jeton volontairement invalide doit être refusé pour « argument invalide » : c'est la preuve que Google l'a bien reçu et traité. */
export function integrityAccessFromProbe(status: number, body: string): IntegrityAccessState {
  if (status === 400 && body.includes('INVALID_ARGUMENT')) return 'ok';
  if (status === 401) return 'key_rejected';
  if (status === 403) return body.includes('SERVICE_DISABLED') || body.includes('has not been used') ? 'api_disabled' : 'forbidden';
  return 'unreachable';
}
