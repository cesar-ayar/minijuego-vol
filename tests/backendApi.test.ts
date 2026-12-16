import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createBackendServer } from '../server/app.ts';
import { parseDotEnvContent, parseServerConfig } from '../server/env.ts';
import {
  buildLetterS3ObjectKey,
  decodeLetterPngDataUrl,
  sanitizeLetterFolio,
} from '../server/imagePayload.ts';
import { RankingStore } from '../server/rankingStore.ts';
import { S3LetterStorage } from '../server/s3LetterStorage.ts';

/** PNG 1×1 transparente válido (firma binaria + chunks reales) para pruebas de correo y QR/S3. */
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Crea un directorio temporal aislado y asegura limpieza al final de la prueba. */
async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pn3e-backend-'));
  try {
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('parseDotEnvContent y parseServerConfig interpretan variables de servidor, SMTP y bucket S3', () => {
  const parsed = parseDotEnvContent(`
    # Comentario
    PORT=4100
    SMTP_HOST=smtp.kiosco.local
    SMTP_PORT=465
    SMTP_FROM="Plan Navidad <hola@kiosco.local>"
    S3_ENDPOINT=http://127.0.0.1:9000
    S3_REGION=auto
    S3_BUCKET=cartas-navidad
    S3_ACCESS_KEY_ID=minioadmin
    S3_SECRET_ACCESS_KEY=miniosecret
    S3_FORCE_PATH_STYLE=true
    S3_PRESIGNED_TTL_SECONDS=7200
  `);

  const cfg = parseServerConfig(parsed, '/tmp/proyecto');
  assert.equal(cfg.port, 4100);
  assert.equal(cfg.smtp?.host, 'smtp.kiosco.local');
  assert.equal(cfg.smtp?.secure, true);
  assert.equal(cfg.smtp?.from, 'Plan Navidad <hola@kiosco.local>');
  assert.equal(cfg.s3?.endpoint, 'http://127.0.0.1:9000');
  assert.equal(cfg.s3?.region, 'auto');
  assert.equal(cfg.s3?.bucket, 'cartas-navidad');
  assert.equal(cfg.s3?.forcePathStyle, true);
  assert.equal(cfg.s3?.urlMode, 'presigned');
  assert.equal(cfg.s3?.presignedTtlSeconds, 7200);

  // Si hay URL base pública y no se fuerza S3_URL_MODE, usa modo público automáticamente
  const publicCfg = parseServerConfig(
    {
      S3_BUCKET: 'cartas-r2',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      S3_PUBLIC_BASE_URL: 'https://cartas.ejemplo.com/',
    },
    '/tmp/proyecto'
  );
  assert.equal(publicCfg.s3?.urlMode, 'public');
  assert.equal(publicCfg.s3?.publicBaseUrl, 'https://cartas.ejemplo.com');
});

test('decodeLetterPngDataUrl valida firma binaria PNG y límite de tamaño', () => {
  const ok = decodeLetterPngDataUrl(VALID_PNG_DATA_URL, 1024 * 1024);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.ok(ok.sizeBytes > 20);
  }

  // Rechaza base64 válido que NO tiene cabecera PNG real
  const fakePng = decodeLetterPngDataUrl(
    `data:image/png;base64,${Buffer.from('no-soy-un-png-real').toString('base64')}`,
    1024 * 1024
  );
  assert.equal(fakePng.ok, false);
  if (!fakePng.ok) {
    assert.equal(fakePng.code, 'INVALID_IMAGE');
  }

  // Rechaza imágenes por encima del límite configurado
  const tooBig = decodeLetterPngDataUrl(VALID_PNG_DATA_URL, 10);
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) {
    assert.equal(tooBig.code, 'IMAGE_TOO_LARGE');
  }

  // Llave S3 compacta y segura
  assert.equal(sanitizeLetterFolio(' pn3e-2026-4821! '), 'PN3E-2026-4821');
  const key = buildLetterS3ObjectKey({
    keyPrefix: '/cartas/2026/../extra/',
    folio: 'PN3E-2026-4821',
    now: new Date('2026-12-15T12:00:00.000Z'),
    randomHex: 'a1b2c3d4e5f6',
  });
  assert.equal(key, 'cartas/2026/extra/2026-12-15/PN3E-2026-4821-a1b2c3d4e5f6.png');
});

test('RankingStore persiste atómicamente en ranking.json, ordena descendente y descarta campos no permitidos', async () => {
  await withTempDir(async (dir) => {
    const rankingPath = path.join(dir, 'nested', 'ranking.json');
    const store = new RankingStore(rankingPath);

    assert.deepEqual(await store.list(), []);

    // Inserciones concurrentes para comprobar serialización y consistencia
    await Promise.all([
      store.addScore({ nombre: 'Sofía', juego: 'patrol', puntaje: 1200 }),
      store.addScore({ nombre: 'Diego', juego: 'snowball', puntaje: 2650 }),
      store.addScore({ nombre: 'Mateo', juego: 'gifts', puntaje: 1850 }),
    ]);

    const rawDisk = JSON.parse(await fs.readFile(rankingPath, 'utf8')) as Array<
      Record<string, unknown>
    >;
    assert.equal(rawDisk.length, 3);
    assert.deepEqual(
      rawDisk.map((r) => r.puntaje),
      [2650, 1850, 1200]
    );
    // Verifica estrictamente que solo existen los 4 campos permitidos
    for (const item of rawDisk) {
      assert.deepEqual(Object.keys(item).sort(), ['id', 'juego', 'nombre', 'puntaje']);
    }

    const filteredSnow = await store.list({ juego: 'snowball' });
    assert.equal(filteredSnow.length, 1);
    assert.equal(filteredSnow[0].juego, 'Patrulla de Bolas de Nieve');
  });
});

test('S3LetterStorage soporta URL prefirmada (bucket privado) y URL pública directa (CDN)', async () => {
  const sampleBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const capturedPut: PutObjectCommand[] = [];
  const capturedGet: GetObjectCommand[] = [];

  // Modo 1: presigned
  const presignedStorage = new S3LetterStorage(
    {
      endpoint: 'http://127.0.0.1:9000',
      region: 'us-east-1',
      bucket: 'cartas-privadas',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      keyPrefix: 'cartas/2026',
      forcePathStyle: true,
      publicBaseUrl: '',
      urlMode: 'presigned',
      presignedTtlSeconds: 3600,
      objectAcl: '',
    },
    {
      putObject: async (cmd) => {
        capturedPut.push(cmd);
        return {};
      },
      signGetObject: async (cmd, expiresIn) => {
        capturedGet.push(cmd);
        assert.equal(expiresIn, 3600);
        return `https://s3.local/cartas-privadas/${cmd.input.Key}?X-Amz-Signature=ok`;
      },
      now: () => new Date('2026-12-15T10:00:00.000Z'),
    }
  );

  const presigned = await presignedStorage.uploadLetterPng({
    buffer: sampleBuffer,
    folio: 'PN3E-2026-7777',
    fileName: 'carta-navidad-sofia-PN3E-2026-7777.png',
  });

  assert.equal(capturedPut.length, 1);
  assert.equal(capturedPut[0].input.ContentType, 'image/png');
  assert.equal(capturedPut[0].input.Bucket, 'cartas-privadas');
  assert.equal(capturedGet.length, 1);
  assert.equal(presigned.urlMode, 'presigned');
  assert.equal(presigned.expiresInSeconds, 3600);
  assert.equal(presigned.expiresAtIso, '2026-12-15T11:00:00.000Z');
  assert.match(presigned.imageUrl, /X-Amz-Signature=ok/);

  // Modo 2: public CDN
  const publicStorage = new S3LetterStorage(
    {
      endpoint: 'https://r2.ejemplo.com',
      region: 'auto',
      bucket: 'cartas-publicas',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      keyPrefix: 'cartas/2026',
      forcePathStyle: false,
      publicBaseUrl: 'https://cdn.navidad.mx',
      urlMode: 'public',
      presignedTtlSeconds: 3600,
      objectAcl: '',
    },
    {
      putObject: async () => ({}),
      signGetObject: async () => {
        throw new Error('No debe firmar URL en modo public');
      },
      now: () => new Date('2026-12-15T10:00:00.000Z'),
    }
  );

  const pub = await publicStorage.uploadLetterPng({
    buffer: sampleBuffer,
    folio: 'PN3E-2026-8888',
    fileName: 'carta-navidad-mateo-PN3E-2026-8888.png',
  });
  assert.equal(pub.urlMode, 'public');
  assert.equal(pub.expiresInSeconds, null);
  assert.equal(pub.expiresAtIso, null);
  assert.ok(pub.imageUrl.startsWith('https://cdn.navidad.mx/cartas/2026/2026-12-15/PN3E-2026-8888-'));
});

/** Invoca `handleRequest` en memoria sin abrir puertos TCP (100% determinístico en cualquier sandbox/CI). */
async function invokeApi(
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  options: { method: string; url: string; body?: unknown }
): Promise<{ status: number; headers: Record<string, string>; json: Record<string, unknown> }> {
  const payload =
    options.body !== undefined ? Buffer.from(JSON.stringify(options.body), 'utf8') : null;
  const reqStream = Readable.from(payload ? [payload] : []);
  const req = Object.assign(reqStream, {
    method: options.method,
    url: options.url,
    headers: {
      host: 'localhost:3001',
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
  }) as unknown as IncomingMessage;

  let status = 200;
  const headers: Record<string, string> = {};
  const chunks: Buffer[] = [];

  const res = {
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return this;
    },
    writeHead(code: number, extraHeaders?: Record<string, string | number>) {
      status = code;
      if (extraHeaders) {
        for (const [key, val] of Object.entries(extraHeaders)) {
          headers[key.toLowerCase()] = String(val);
        }
      }
      return this;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
      }
      return this;
    },
  } as unknown as ServerResponse;

  await handleRequest(req, res);
  const rawBody = Buffer.concat(chunks).toString('utf8');
  return {
    status,
    headers,
    json: rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {},
  };
}

test('Servidor HTTP responde /api/health, /api/ranking, /api/letter-email y /api/letter-qr de punta a punta', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        HOST: '127.0.0.1',
        PORT: '0',
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );

    const sentEmails: Array<{ to: string; folio: string }> = [];
    const uploadedLetters: Array<{ folio: string; sizeBytes: number }> = [];

    const { handleRequest } = createBackendServer(config, {
      emailService: {
        async sendLetterEmail(input) {
          sentEmails.push({
            to: String(input.to),
            folio: String(input.folio ?? ''),
          });
          return {
            messageId: '<msg-test@plan-navidad.local>',
            to: String(input.to),
            folio: String(input.folio ?? 'PN3E-2026-0001'),
            fileName: 'carta-navidad-sofia-PN3E-2026-0001.png',
          };
        },
      },
      letterStorage: {
        async uploadLetterPng(input) {
          uploadedLetters.push({ folio: input.folio, sizeBytes: input.buffer.length });
          return {
            bucket: 'bucket-kiosco',
            objectKey: `cartas/2026/${input.folio}.png`,
            fileName: input.fileName,
            sizeBytes: input.buffer.length,
            imageUrl: `https://cdn.kiosco.mx/cartas/2026/${input.folio}.png`,
            urlMode: 'public',
            expiresInSeconds: null,
            expiresAtIso: null,
          };
        },
      },
    });

    // 1) Health check
    const healthRes = await invokeApi(handleRequest, { method: 'GET', url: '/api/health' });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.json.ok, true);
    assert.deepEqual(healthRes.json.capabilities, { ranking: true, email: true, qrS3: true });

    // 2) Ranking POST + GET con filtro
    const postRank = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/ranking',
      body: {
        nombre: 'Valentina',
        juego: 'lanterns',
        puntaje: 2150,
        deseoSecreto: 'esto nunca debe guardarse',
      },
    });
    assert.equal(postRank.status, 201);
    const created = postRank.json.created as { nombre: string; juego: string; puntaje: number };
    const rankEntries = postRank.json.entries as Array<Record<string, unknown>>;
    assert.equal(created.juego, 'Ruta de Faroles y Constelaciones');
    assert.equal('deseoSecreto' in rankEntries[0], false);

    const getRank = await invokeApi(handleRequest, {
      method: 'GET',
      url: '/api/ranking?juego=lanterns',
    });
    assert.equal(getRank.status, 200);
    const filteredEntries = getRank.json.entries as Array<{ nombre: string }>;
    assert.equal(filteredEntries.length, 1);
    assert.equal(filteredEntries[0].nombre, 'Valentina');

    // 3) Envío de carta por correo
    const emailRes = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      body: {
        to: 'familia@correo.com',
        folio: 'PN3E-2026-4821',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(emailRes.status, 200);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'familia@correo.com');

    // 4) Subida a S3 + generación real de código QR PNG
    const qrRes = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      body: {
        folio: 'PN3E-2026-4821',
        childName: 'Sofía Martínez',
        imageDataUrl: VALID_PNG_DATA_URL,
      },
    });
    assert.equal(qrRes.status, 201);
    assert.equal(qrRes.json.ok, true);
    assert.equal(qrRes.json.imageUrl, 'https://cdn.kiosco.mx/cartas/2026/PN3E-2026-4821.png');
    assert.ok(String(qrRes.json.qrDataUrl).startsWith('data:image/png;base64,'));
    assert.equal(uploadedLetters.length, 1);

    // 5) Rechaza PNG inválido en /api/letter-qr con HTTP 400
    const badQrRes = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      body: {
        folio: 'PN3E-2026-4821',
        imageDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
    });
    assert.equal(badQrRes.status, 400);
  });
});

test('Servidor devuelve 503 controlado si SMTP o S3 no están configurados', async () => {
  await withTempDir(async (dir) => {
    const config = parseServerConfig(
      {
        HOST: '127.0.0.1',
        PORT: '0',
        SERVE_STATIC: 'false',
        RANKING_FILE_PATH: path.join(dir, 'ranking.json'),
      },
      dir
    );
    const { handleRequest } = createBackendServer(config);

    const emailRes = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/letter-email',
      body: { to: 'a@b.com', imageDataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(emailRes.status, 503);
    assert.equal(emailRes.json.code, 'SMTP_NOT_CONFIGURED');

    const qrRes = await invokeApi(handleRequest, {
      method: 'POST',
      url: '/api/letter-qr',
      body: { folio: 'PN3E-2026-0001', imageDataUrl: VALID_PNG_DATA_URL },
    });
    assert.equal(qrRes.status, 503);
    assert.equal(qrRes.json.code, 'S3_NOT_CONFIGURED');
  });
});
