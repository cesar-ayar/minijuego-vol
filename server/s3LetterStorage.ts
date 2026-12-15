// Almacenamiento de cartas PNG en buckets compatibles con S3 y generación de URL de descarga

import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type ObjectCannedACL,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { S3StorageConfig, S3UrlMode } from './env.ts';
import { buildLetterS3ObjectKey, sanitizeLetterFolio } from './imagePayload.ts';

/** Parámetros necesarios para subir la tarjeta PNG oficial de una carta al bucket S3. */
export interface UploadLetterPngInput {
  buffer: Buffer;
  folio: string;
  fileName: string;
}

/** Metadatos del objeto almacenado en S3 y enlace listo para codificar en QR. */
export interface UploadedLetterAsset {
  bucket: string;
  objectKey: string;
  fileName: string;
  sizeBytes: number;
  imageUrl: string;
  urlMode: S3UrlMode;
  expiresInSeconds: number | null;
  expiresAtIso: string | null;
}

/** Contrato mínimo de almacenamiento de cartas para facilitar pruebas e intercambio de proveedor. */
export interface LetterStorageProvider {
  uploadLetterPng(input: UploadLetterPngInput): Promise<UploadedLetterAsset>;
}

/** Dependencias inyectables del cliente S3 para pruebas unitarias determinísticas. */
export interface S3LetterStorageDeps {
  putObject?: (command: PutObjectCommand) => Promise<unknown>;
  signGetObject?: (command: GetObjectCommand, expiresIn: number) => Promise<string>;
  now?: () => Date;
}

/** Codifica cada segmento de una llave S3 preservando las barras separadoras `/`. */
export function encodeS3ObjectKeyPath(objectKey: string): string {
  return objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Cliente de almacenamiento para buckets compatibles con S3 (AWS S3, Cloudflare R2,
 * MinIO, DigitalOcean Spaces, Backblaze B2, Alibaba OSS S3-compatible).
 */
export class S3LetterStorage implements LetterStorageProvider {
  private readonly config: S3StorageConfig;
  private readonly putObjectFn: (command: PutObjectCommand) => Promise<unknown>;
  private readonly signGetObjectFn: (command: GetObjectCommand, expiresIn: number) => Promise<string>;
  private readonly nowFn: () => Date;

  constructor(config: S3StorageConfig, deps: S3LetterStorageDeps = {}) {
    this.config = config;
    this.nowFn = deps.now ?? (() => new Date());

    if (deps.putObject && deps.signGetObject) {
      this.putObjectFn = deps.putObject;
      this.signGetObjectFn = deps.signGetObject;
    } else {
      const client = new S3Client({
        region: config.region,
        endpoint: config.endpoint || undefined,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });

      this.putObjectFn = deps.putObject ?? ((cmd) => client.send(cmd));
      this.signGetObjectFn =
        deps.signGetObject ?? ((cmd, expiresIn) => getSignedUrl(client, cmd, { expiresIn }));
    }
  }

  /** Sube el PNG al bucket S3 y devuelve la URL pública o prefirmada lista para escanear con QR. */
  public async uploadLetterPng(input: UploadLetterPngInput): Promise<UploadedLetterAsset> {
    const now = this.nowFn();
    const safeFolio = sanitizeLetterFolio(input.folio);
    const safeFileName = input.fileName.replace(/["\\\r\n]+/g, '') || `carta-${safeFolio}.png`;
    const objectKey = buildLetterS3ObjectKey({
      keyPrefix: this.config.keyPrefix,
      folio: safeFolio,
      now,
    });

    const contentDisposition = `inline; filename="${safeFileName}"`;
    const putCommand = new PutObjectCommand({
      Bucket: this.config.bucket,
      Key: objectKey,
      Body: input.buffer,
      ContentType: 'image/png',
      ContentDisposition: contentDisposition,
      CacheControl: 'public, max-age=604800',
      Metadata: {
        folio: safeFolio,
        project: 'plan-navidad-iii-e',
      },
      ...(this.config.objectAcl ? { ACL: this.config.objectAcl as ObjectCannedACL } : {}),
    });

    await this.putObjectFn(putCommand);

    // En modo público con URL base (CDN / dominio público del bucket), devuelve enlace directo
    if (this.config.urlMode === 'public' && this.config.publicBaseUrl) {
      const imageUrl = `${this.config.publicBaseUrl}/${encodeS3ObjectKeyPath(objectKey)}`;
      return {
        bucket: this.config.bucket,
        objectKey,
        fileName: safeFileName,
        sizeBytes: input.buffer.length,
        imageUrl,
        urlMode: 'public',
        expiresInSeconds: null,
        expiresAtIso: null,
      };
    }

    // Por defecto genera una URL prefirmada de lectura (funciona con buckets privados sin ACL público)
    const getCommand = new GetObjectCommand({
      Bucket: this.config.bucket,
      Key: objectKey,
      ResponseContentType: 'image/png',
      ResponseContentDisposition: contentDisposition,
    });
    const expiresInSeconds = this.config.presignedTtlSeconds;
    const imageUrl = await this.signGetObjectFn(getCommand, expiresInSeconds);
    const expiresAtIso = new Date(now.getTime() + expiresInSeconds * 1000).toISOString();

    return {
      bucket: this.config.bucket,
      objectKey,
      fileName: safeFileName,
      sizeBytes: input.buffer.length,
      imageUrl,
      urlMode: 'presigned',
      expiresInSeconds,
      expiresAtIso,
    };
  }
}
