import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { hasPermission } from '../lib/rbac.ts';
import type { PermissionCode, RoleCode } from '../types/domain.ts';

export interface ApiPrincipal {
  authType: 'BEARER_SESSION' | 'API_KEY';
  userId: string;
  organizationId: string;
  roleCode: RoleCode;
  keyId?: string;
  label: string;
}

export interface StoredApiKeyRecord {
  id: string;
  organizationId: string;
  label: string;
  keyPrefix: string;
  keySalt: string;
  keyHash: string;
  roleCode: RoleCode;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface PublicApiKeyView {
  id: string;
  organizationId: string;
  label: string;
  keyPrefix: string;
  roleCode: RoleCode;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface AuthenticatedApiRequest extends Request {
  apiPrincipal?: ApiPrincipal;
}

const DEFAULT_ORG_ID = '22222222-2222-4222-8222-222222222222';
const TOKEN_TTL_SECONDS = 3600;
const AUTH_RATE_WINDOW_MS = 60_000;
const AUTH_RATE_MAX_ATTEMPTS = 25;

// Ephemeral fallback signing key per server process if API_SESSION_SECRET is unset
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

interface AdminPasscodeRecord {
  salt: string;
  hash: string;
  claimedAt: string;
  claimedBy: string;
}

let claimedAdminPasscode: AdminPasscodeRecord | null = null;
const apiKeyStore = new Map<string, StoredApiKeyRecord>();
const authRateLimiter = new Map<string, number[]>();

function getSigningSecret(): string {
  const configured = process.env.API_SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SIGNING_SECRET;
}

function getEnvMasterPasscode(): string | null {
  const val = process.env.API_MASTER_KEY?.trim();
  return val && val.length > 0 ? val : null;
}

function hashWithScrypt(secret: string, saltHex: string): string {
  return crypto.scryptSync(secret, saltHex, 64).toString('hex');
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function safeEqualUtf8(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function getApiAuthBootstrapStatus(): {
  envMasterConfigured: boolean;
  adminClaimed: boolean;
  bootstrapRequired: boolean;
} {
  const envMasterConfigured = getEnvMasterPasscode() !== null;
  const adminClaimed = claimedAdminPasscode !== null;
  return {
    envMasterConfigured,
    adminClaimed,
    bootstrapRequired: !envMasterConfigured && !adminClaimed,
  };
}

export function isApiSessionSigningSecretConfigured(): boolean {
  const configured = process.env.API_SESSION_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function claimFirstRunApiPasscode(passcode: string, claimedBy = 'admin'): {
  claimed: boolean;
  claimedAt: string;
} {
  if (getEnvMasterPasscode() !== null || claimedAdminPasscode !== null) {
    throw new ApiAuthHttpError(
      409,
      'API_AUTH_ALREADY_CONFIGURED',
      'Passcode admin API sudah ditetapkan dan tidak dapat diklaim ulang.'
    );
  }
  if (passcode.trim().length < 8) {
    throw new ApiAuthHttpError(
      400,
      'VAL_WEAK_PASSCODE',
      'Passcode admin API minimal harus 8 karakter.'
    );
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashWithScrypt(passcode.trim(), salt);
  const claimedAt = new Date().toISOString();
  claimedAdminPasscode = {
    salt,
    hash,
    claimedAt,
    claimedBy,
  };
  return { claimed: true, claimedAt };
}

export function verifyApiAdminPasscode(passcode: string): boolean {
  const candidate = passcode.trim();
  if (!candidate) return false;

  const envMaster = getEnvMasterPasscode();
  if (envMaster !== null) {
    return safeEqualUtf8(candidate, envMaster);
  }

  if (claimedAdminPasscode !== null) {
    const candidateHash = hashWithScrypt(candidate, claimedAdminPasscode.salt);
    return safeEqualHex(candidateHash, claimedAdminPasscode.hash);
  }

  return false;
}

export function issueSignedBearerToken(params: {
  userId: string;
  organizationId?: string;
  roleCode: RoleCode;
  label?: string;
}): { token: string; expiresIn: number; expiresAt: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + TOKEN_TTL_SECONDS;
  const payload = {
    sub: params.userId,
    org: params.organizationId ?? DEFAULT_ORG_ID,
    role: params.roleCode,
    label: params.label ?? 'API Session',
    iat: nowSec,
    exp: expSec,
    jti: crypto.randomUUID(),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  return {
    token: `${encodedPayload}.${signature}`,
    expiresIn: TOKEN_TTL_SECONDS,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

export function verifySignedBearerToken(token: string): ApiPrincipal | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqualUtf8(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: string;
      org?: string;
      role?: RoleCode;
      label?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.org || !parsed.role || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Math.floor(Date.now() / 1000) >= parsed.exp) {
      return null;
    }
    return {
      authType: 'BEARER_SESSION',
      userId: parsed.sub,
      organizationId: parsed.org,
      roleCode: parsed.role,
      label: parsed.label ?? 'API Session',
    };
  } catch {
    return null;
  }
}

export function createTenantApiKey(params: {
  organizationId: string;
  label: string;
  roleCode: RoleCode;
  createdBy: string;
  expiresInDays?: number | null;
}): { record: PublicApiKeyView; rawKey: string } {
  const id = crypto.randomUUID();
  const secretToken = crypto.randomBytes(24).toString('base64url');
  const rawKey = `ck_live_${secretToken}`;
  const keyPrefix = rawKey.slice(0, 15);
  const keySalt = crypto.randomBytes(16).toString('hex');
  const keyHash = hashWithScrypt(rawKey, keySalt);
  const createdAt = new Date().toISOString();
  const expiresAt =
    params.expiresInDays && params.expiresInDays > 0
      ? new Date(Date.now() + params.expiresInDays * 86_400_000).toISOString()
      : null;

  const stored: StoredApiKeyRecord = {
    id,
    organizationId: params.organizationId,
    label: params.label.trim(),
    keyPrefix,
    keySalt,
    keyHash,
    roleCode: params.roleCode,
    createdBy: params.createdBy,
    createdAt,
    expiresAt,
    lastUsedAt: null,
    revokedAt: null,
  };

  apiKeyStore.set(id, stored);
  return {
    record: toPublicApiKeyView(stored),
    rawKey,
  };
}

export function listTenantApiKeys(organizationId: string): PublicApiKeyView[] {
  return Array.from(apiKeyStore.values())
    .filter((k) => k.organizationId === organizationId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map(toPublicApiKeyView);
}

export function revokeTenantApiKey(organizationId: string, keyId: string): PublicApiKeyView | null {
  const existing = apiKeyStore.get(keyId);
  if (!existing || existing.organizationId !== organizationId) {
    return null;
  }
  if (!existing.revokedAt) {
    existing.revokedAt = new Date().toISOString();
  }
  return toPublicApiKeyView(existing);
}

export function verifyRawApiKey(rawKey: string): ApiPrincipal | null {
  const clean = rawKey.trim();
  if (!clean.startsWith('ck_live_')) {
    return null;
  }
  const prefix = clean.slice(0, 15);
  const nowMs = Date.now();

  for (const record of apiKeyStore.values()) {
    if (record.keyPrefix !== prefix) continue;
    if (record.revokedAt) continue;
    if (record.expiresAt && new Date(record.expiresAt).getTime() <= nowMs) continue;

    const candidateHash = hashWithScrypt(clean, record.keySalt);
    if (safeEqualHex(candidateHash, record.keyHash)) {
      record.lastUsedAt = new Date().toISOString();
      return {
        authType: 'API_KEY',
        userId: `api-key:${record.id}`,
        organizationId: record.organizationId,
        roleCode: record.roleCode,
        keyId: record.id,
        label: record.label,
      };
    }
  }
  return null;
}

function toPublicApiKeyView(record: StoredApiKeyRecord): PublicApiKeyView {
  const expired = record.expiresAt ? new Date(record.expiresAt).getTime() <= Date.now() : false;
  return {
    id: record.id,
    organizationId: record.organizationId,
    label: record.label,
    keyPrefix: `${record.keyPrefix}••••`,
    roleCode: record.roleCode,
    createdBy: record.createdBy,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastUsedAt: record.lastUsedAt,
    revokedAt: record.revokedAt,
    active: !record.revokedAt && !expired,
  };
}

export function checkAuthRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const timestamps = (authRateLimiter.get(clientKey) ?? []).filter(
    (ts) => now - ts < AUTH_RATE_WINDOW_MS
  );
  if (timestamps.length >= AUTH_RATE_MAX_ATTEMPTS) {
    authRateLimiter.set(clientKey, timestamps);
    return false;
  }
  timestamps.push(now);
  authRateLimiter.set(clientKey, timestamps);
  return true;
}

export function requireApiAuth(
  req: AuthenticatedApiRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.header('authorization')?.trim() ?? '';
  const apiKeyHeader = req.header('x-api-key')?.trim() ?? '';

  let principal: ApiPrincipal | null = null;
  if (apiKeyHeader) {
    principal = verifyRawApiKey(apiKeyHeader);
  } else if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    principal = verifySignedBearerToken(token);
  }

  if (!principal) {
    res.status(401).json({
      ok: false,
      code: 'AUTH_REQUIRED',
      message:
        'Autentikasi API diperlukan. Kirim header "Authorization: Bearer <token>" atau "X-API-Key: <key>".',
    });
    return;
  }

  req.apiPrincipal = principal;
  next();
}

export function requireApiPermission(permission: PermissionCode) {
  return (req: AuthenticatedApiRequest, res: Response, next: NextFunction): void => {
    const principal = req.apiPrincipal;
    if (!principal) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        message: 'Sesi API tidak ditemukan.',
      });
      return;
    }
    if (!hasPermission(principal.roleCode, permission)) {
      res.status(403).json({
        ok: false,
        code: 'AUTHZ_DENIED',
        message: `Role "${principal.roleCode}" tidak memiliki izin "${permission}".`,
      });
      return;
    }
    next();
  };
}

export class ApiAuthHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function resetApiAuthStateForTests(): void {
  claimedAdminPasscode = null;
  apiKeyStore.clear();
  authRateLimiter.clear();
}
