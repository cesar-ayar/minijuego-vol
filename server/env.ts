// Carga de variables de entorno (.env) y configuración tipada del backend del kiosco

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Directorio raíz del repositorio. */
export const PROJECT_ROOT_DIR = path.resolve(__dirname, '..');

/** Límite mínimo (64 KB), por defecto (5 MB) y máximo (20 MB) para la carta PNG. */
const MIN_IMAGE_BYTES = 64 * 1024;
const DEFAULT_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** TTL permitido para URLs prefirmadas S3 SigV4 (1 min a 7 días). */
const MIN_PRESIGNED_TTL_SECONDS = 60;
const DEFAULT_PRESIGNED_TTL_SECONDS = 86_400;
const MAX_PRESIGNED_TTL_SECONDS = 604_800;

/** Modo de enlace público o prefirmado para compartir la imagen alojada en S3. */
export type S3UrlMode = 'presigned' | 'public';

/** Configuración del transporte SMTP para envío de cartas por correo electrónico. */
export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo: string;
  timeoutMs: number;
  tlsRejectUnauthorized: boolean;
}

/** Configuración de almacenamiento en bucket compatible con S3 para cartas y códigos QR. */
export interface S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix: string;
  forcePathStyle: boolean;
  publicBaseUrl: string;
  urlMode: S3UrlMode;
  presignedTtlSeconds: number;
  objectAcl: string;
}

/** Configuración consolidada del servidor HTTP de Plan Navidad-III-E. */
export interface ServerConfig {
  host: string;
  port: number;
  serveStatic: boolean;
  staticDir: string;
  corsOrigin: string;
  rankingFilePath: string;
  letterMaxImageBytes: number;
  smtp: SmtpConfig | null;
  s3: S3StorageConfig | null;
}

/** Parsea el contenido de un archivo `.env` sin dependencias externas. */
export function parseDotEnvContent(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    if (!key) continue;

    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

/**
 * Carga variables desde `.env` en la raíz del proyecto sin sobrescribir
 * las que ya estén presentes en `process.env`.
 */
export async function loadDotEnvFile(envPath = path.join(PROJECT_ROOT_DIR, '.env')): Promise<void> {
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    const parsed = parseDotEnvContent(raw);
    for (const [key, value] of Object.entries(parsed)) {
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // Si no existe `.env`, continúa usando exclusivamente el entorno del sistema
  }
}

/** Interpreta un entero acotado dentro de un rango seguro. */
function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/** Interpreta un booleano textual (`true`/`1`/`yes`/`on` vs `false`/`0`/`no`/`off`). */
function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw || !raw.trim()) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  return fallback;
}

/** Normaliza rutas relativas tomando como base el directorio raíz del proyecto. */
function resolveProjectPath(rawPath: string | undefined, fallbackRelative: string, rootDir: string): string {
  const value = rawPath?.trim();
  if (!value) {
    return path.resolve(rootDir, fallbackRelative);
  }
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}

/** Construye la configuración tipada del backend a partir de un mapa de variables de entorno. */
export function parseServerConfig(
  env: Record<string, string | undefined> = process.env,
  rootDir = PROJECT_ROOT_DIR
): ServerConfig {
  const host = env.HOST?.trim() || '0.0.0.0';
  const port = parseBoundedInt(env.PORT, 3001, 0, 65535);
  const serveStatic = parseBoolean(env.SERVE_STATIC, true);
  const staticDir = resolveProjectPath(env.STATIC_DIR, 'dist', rootDir);
  const corsOrigin = env.CORS_ORIGIN?.trim() || '';
  const rankingFilePath = resolveProjectPath(env.RANKING_FILE_PATH, 'data/ranking.json', rootDir);
  const letterMaxImageBytes = parseBoundedInt(
    env.LETTER_MAX_IMAGE_BYTES,
    DEFAULT_IMAGE_BYTES,
    MIN_IMAGE_BYTES,
    MAX_IMAGE_BYTES
  );

  // Configuración SMTP (opcional: si falta host o remitente, el servicio reporta no configurado)
  const smtpHost = env.SMTP_HOST?.trim() || '';
  const smtpPort = parseBoundedInt(env.SMTP_PORT, 587, 1, 65535);
  const smtpUser = env.SMTP_USER?.trim() || '';
  const smtpPass = env.SMTP_PASS?.trim() || '';
  const smtpFrom = env.SMTP_FROM?.trim() || smtpUser;
  const smtp: SmtpConfig | null =
    smtpHost && smtpFrom
      ? {
          host: smtpHost,
          port: smtpPort,
          secure: parseBoolean(env.SMTP_SECURE, smtpPort === 465),
          user: smtpUser,
          pass: smtpPass,
          from: smtpFrom,
          replyTo: env.SMTP_REPLY_TO?.trim() || '',
          timeoutMs: parseBoundedInt(env.SMTP_TIMEOUT_MS, 10_000, 1_500, 60_000),
          tlsRejectUnauthorized: parseBoolean(env.SMTP_TLS_REJECT_UNAUTHORIZED, true),
        }
      : null;

  // Configuración S3 compatible (AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2, OSS)
  const s3Bucket = env.S3_BUCKET?.trim() || '';
  const s3AccessKeyId = env.S3_ACCESS_KEY_ID?.trim() || '';
  const s3SecretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim() || '';
  const s3Endpoint = env.S3_ENDPOINT?.trim() || '';
  const s3PublicBaseUrl = (env.S3_PUBLIC_BASE_URL?.trim() || '').replace(/\/+$/, '');
  const rawUrlMode = env.S3_URL_MODE?.trim().toLowerCase();
  const s3UrlMode: S3UrlMode =
    rawUrlMode === 'public'
      ? 'public'
      : rawUrlMode === 'presigned'
        ? 'presigned'
        : s3PublicBaseUrl
          ? 'public'
          : 'presigned';

  const s3: S3StorageConfig | null =
    s3Bucket && s3AccessKeyId && s3SecretAccessKey
      ? {
          endpoint: s3Endpoint,
          region: env.S3_REGION?.trim() || 'us-east-1',
          bucket: s3Bucket,
          accessKeyId: s3AccessKeyId,
          secretAccessKey: s3SecretAccessKey,
          keyPrefix: (env.S3_KEY_PREFIX?.trim() || 'cartas/2026').replace(/^\/+|\/+$/g, ''),
          forcePathStyle: parseBoolean(env.S3_FORCE_PATH_STYLE, false),
          publicBaseUrl: s3PublicBaseUrl,
          urlMode: s3UrlMode,
          presignedTtlSeconds: parseBoundedInt(
            env.S3_PRESIGNED_TTL_SECONDS,
            DEFAULT_PRESIGNED_TTL_SECONDS,
            MIN_PRESIGNED_TTL_SECONDS,
            MAX_PRESIGNED_TTL_SECONDS
          ),
          objectAcl: env.S3_OBJECT_ACL?.trim() || '',
        }
      : null;

  return {
    host,
    port,
    serveStatic,
    staticDir,
    corsOrigin,
    rankingFilePath,
    letterMaxImageBytes,
    smtp,
    s3,
  };
}
