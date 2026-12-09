#!/usr/bin/env node
/**
 * Generador de videos de introducción para Plan Navidad-III-E mediante la API de Alibaba Cloud (Model Studio / DashScope).
 *
 * Lee las 6 variantes desde `ai/prompts/videos/intro.md`, adjunta como contexto visual las imágenes
 * `imagenes/fondos/F_Intro.jpeg` (Image 1) e `imagenes/V_Bravo_Victoria.jpg` (Image 2),
 * consume la API asíncrona de generación de video en el workspace configurado y descarga
 * cada resultado en `public/videos/intro/Intro_XX.mp4`.
 *
 * Uso rápido:
 *   export ALIBABA_API_KEY="sk-tu-api-key"
 *   node scripts/generate-intro-videos.mjs --all
 *   node scripts/generate-intro-videos.mjs --variant 01,03
 *   node scripts/generate-intro-videos.mjs --variant 01 --dry-run
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Rutas base del proyecto
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Constantes por defecto solicitadas para el proyecto
const DEFAULT_BASE_URL =
  'https://ws-nwf2ugfw53n15tsz.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'wan2.7-r2v';
const DEFAULT_PROMPTS_PATH = path.join(ROOT_DIR, 'ai/prompts/videos/intro.md');
const DEFAULT_OUTPUT_DIR = path.join(ROOT_DIR, 'public/videos/intro');
const DEFAULT_REF_INTRO = path.join(ROOT_DIR, 'imagenes/fondos/F_Intro.jpeg');
const DEFAULT_REF_CHARS = path.join(ROOT_DIR, 'imagenes/V_Bravo_Victoria.jpg');
const DEFAULT_REF_CHEYENNE = path.join(ROOT_DIR, 'imagenes/V_Cheyenne.jpg');

// Parámetros de consulta periódica (polling) de tareas asíncronas
const POLL_INTERVAL_MS = 10_000;
const MAX_POLL_ATTEMPTS = 90; // 15 minutos máximo por video

/**
 * Carga variables desde un archivo `.env` local en la raíz del proyecto sin sobrescribir
 * las variables de entorno que ya estén definidas en la terminal.
 */
async function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      // Quita comillas simples o dobles envolventes si existen
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // Si no existe `.env`, se continúa usando las variables del entorno actual
  }
}

/**
 * Interpreta los argumentos de línea de comandos y combina valores con variables de entorno.
 * @param {string[]} argv Argumentos recibidos por el proceso.
 */
function parseArgs(argv) {
  const opts = {
    apiKey: process.env.ALIBABA_API_KEY || process.env.DASHSCOPE_API_KEY || '',
    baseUrl: process.env.ALIBABA_API_BASE_URL || DEFAULT_BASE_URL,
    customVideoEndpoint: process.env.ALIBABA_VIDEO_ENDPOINT || '',
    model: process.env.ALIBABA_VIDEO_MODEL || DEFAULT_MODEL,
    promptsPath: DEFAULT_PROMPTS_PATH,
    outputDir: DEFAULT_OUTPUT_DIR,
    refIntro: process.env.REF_INTRO_PATH || DEFAULT_REF_INTRO,
    refChars: process.env.REF_CHARS_PATH || DEFAULT_REF_CHARS,
    refCheyenne: process.env.REF_CHEYENNE_PATH || DEFAULT_REF_CHEYENNE,
    refIntroUrl: process.env.REF_INTRO_URL || '',
    refCharsUrl: process.env.REF_CHARS_URL || '',
    refCheyenneUrl: process.env.REF_CHEYENNE_URL || '',
    imageMode: process.env.ALIBABA_IMAGE_MODE || 'base64', // base64 | oss | url
    endpointMode: process.env.ALIBABA_ENDPOINT_MODE || 'dashscope', // dashscope | compatible
    includeCheyenne: false,
    variants: [],
    all: false,
    force: false,
    dryRun: false,
    checkAuth: false,
    pollIntervalMs: POLL_INTERVAL_MS,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Falta un valor después del parámetro ${arg}`);
      }
      return argv[++i];
    };

    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--api-key':
        opts.apiKey = next();
        break;
      case '--base-url':
        opts.baseUrl = next();
        break;
      case '--model':
        opts.model = next();
        break;
      case '--variant':
      case '--variants':
        opts.variants = next()
          .split(',')
          .map((v) => v.trim().padStart(2, '0'))
          .filter(Boolean);
        break;
      case '--all':
        opts.all = true;
        break;
      case '--image-mode':
        opts.imageMode = next();
        break;
      case '--endpoint-mode':
        opts.endpointMode = next();
        break;
      case '--ref-intro-url':
        opts.refIntroUrl = next();
        break;
      case '--ref-chars-url':
        opts.refCharsUrl = next();
        break;
      case '--include-cheyenne':
        opts.includeCheyenne = true;
        break;
      case '--output-dir':
        opts.outputDir = path.resolve(next());
        break;
      case '--poll-seconds':
        opts.pollIntervalMs = Math.max(2, Number(next())) * 1000;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--check-auth':
        opts.checkAuth = true;
        break;
      default:
        throw new Error(`Parámetro desconocido: ${arg}. Usa --help para ver opciones.`);
    }
  }

  // Si no se especificaron variantes concretas, por defecto se procesan todas
  if (!opts.all && opts.variants.length === 0) {
    opts.all = true;
  }

  return opts;
}

/**
 * Muestra la ayuda de uso en consola.
 */
function printHelp() {
  console.log(`
Generador de Videos Intro — Plan Navidad-III-E (API Alibaba Cloud)

Variables de entorno admitidas:
  ALIBABA_API_KEY         API Key de Alibaba Cloud Model Studio (o DASHSCOPE_API_KEY)
  ALIBABA_API_BASE_URL    URL base del workspace (por defecto: ${DEFAULT_BASE_URL})
  ALIBABA_VIDEO_MODEL     Modelo de video (por defecto: ${DEFAULT_MODEL})
  ALIBABA_IMAGE_MODE      Modo de envío de imágenes de referencia: base64 | oss | url
  ALIBABA_ENDPOINT_MODE   Protocolo de envío: dashscope (nativo Wan) | compatible

Opciones CLI:
  --api-key <clave>       Sobrescribe la variable de entorno ALIBABA_API_KEY
  --base-url <url>        Sobrescribe la URL base de Alibaba
  --model <modelo>        Modelo a usar (ej. wan2.7-r2v, wan2.6-r2v, wan2.6-i2v-flash)
  --variant <lista>       Variantes específicas separadas por coma (ej. 01 o 01,03,06)
  --all                   Genera las 6 variantes (Intro_01 a Intro_06)
  --image-mode <modo>     base64 (default) | oss (subida temporal DashScope) | url
  --include-cheyenne      Agrega imagenes/V_Cheyenne.jpg como Image 3 de referencia
  --force                 Regenera y sobrescribe archivos Intro_XX.mp4 existentes
  --dry-run               Valida prompts, imágenes y muestra el payload sin consumir API
  --check-auth            Comprueba conexión y API key contra /compatible-mode/v1/models
  --help                  Muestra esta ayuda

Ejemplos:
  ALIBABA_API_KEY="sk-xxx" node scripts/generate-intro-videos.mjs --variant 01 --dry-run
  ALIBABA_API_KEY="sk-xxx" node scripts/generate-intro-videos.mjs --variant 01
  ALIBABA_API_KEY="sk-xxx" node scripts/generate-intro-videos.mjs --all
`);
}

/**
 * Extrae el prompt negativo compartido y las 6 variantes desde `ai/prompts/videos/intro.md`.
 * @param {string} markdownPath Ruta absoluta del archivo Markdown con los prompts.
 */
async function parsePromptsMarkdown(markdownPath) {
  const content = await fs.readFile(markdownPath, 'utf8');

  // Extrae el prompt negativo compartido
  const negMatch = content.match(
    /<!--\s*negative_prompt:start\s*-->([\s\S]*?)<!--\s*negative_prompt:end\s*-->/i
  );
  const negativePrompt = negMatch ? negMatch[1].trim() : '';

  // Extrae cada bloque de variante identificado con marcadores HTML
  const variantRegex =
    /##\s+Variante\s+(\d+)\s+—\s+([^\n]+)[\s\S]*?-\s+\*\*Duración:\*\*\s+`(\d+)`\s+segundos[\s\S]*?<!--\s*prompt:\1:start\s*-->([\s\S]*?)<!--\s*prompt:\1:end\s*-->/gi;

  const variants = [];
  let match;
  while ((match = variantRegex.exec(content)) !== null) {
    const id = match[1].padStart(2, '0');
    const title = match[2].trim();
    const duration = Number(match[3]);
    const prompt = match[4].trim();

    if (duration < 12 || duration > 15) {
      throw new Error(
        `La variante ${id} tiene duración ${duration}s fuera del rango requerido (12-15s).`
      );
    }

    variants.push({
      id,
      fileName: `Intro_${id}.mp4`,
      title,
      duration,
      prompt,
      negativePrompt,
    });
  }

  if (variants.length === 0) {
    throw new Error(`No se encontraron variantes válidas en ${markdownPath}`);
  }

  return variants;
}

/**
 * Resuelve los endpoints del workspace de Alibaba Cloud a partir de la URL configurada.
 * Mantiene el host workspace intacto para usar tanto `/compatible-mode/v1` como los
 * endpoints nativos asíncronos de síntesis de video (`/api/v1/services/aigc/...`).
 *
 * @param {string} baseUrl URL base configurada.
 * @param {string} customVideoEndpoint URL personalizada opcional para envío de video.
 */
function resolveAlibabaEndpoints(baseUrl, customVideoEndpoint) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const parsed = new URL(cleanBase);
  const workspaceOrigin = parsed.origin;

  return {
    workspaceOrigin,
    compatibleBase: cleanBase,
    modelsUrl: `${cleanBase}/models`,
    synthesisUrl:
      customVideoEndpoint ||
      `${workspaceOrigin}/api/v1/services/aigc/video-generation/video-synthesis`,
    compatibleVideoUrl: `${cleanBase}/videos/generations`,
    taskUrl: (taskId) => `${workspaceOrigin}/api/v1/tasks/${encodeURIComponent(taskId)}`,
    uploadPolicyUrl: (model) =>
      `${workspaceOrigin}/api/v1/uploads?action=getPolicy&model=${encodeURIComponent(model)}`,
  };
}

/**
 * Detecta el tipo MIME según extensión de imagen.
 * @param {string} filePath Ruta local del archivo.
 */
function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

/**
 * Convierte una imagen local a Data URI Base64.
 * @param {string} filePath Ruta absoluta de la imagen.
 */
async function imageToDataUri(filePath) {
  const buffer = await fs.readFile(filePath);
  const mime = getMimeType(filePath);
  return {
    bytes: buffer.length,
    uri: `data:${mime};base64,${buffer.toString('base64')}`,
  };
}

/**
 * Sube una imagen local al almacenamiento temporal OSS de DashScope y devuelve su URI `oss://...`.
 * @param {string} filePath Ruta local de la imagen.
 * @param {string} model Modelo de destino.
 * @param {string} apiKey Clave de API de Alibaba Cloud.
 * @param {ReturnType<typeof resolveAlibabaEndpoints>} endpoints Endpoints resueltos.
 */
async function uploadImageToTempOss(filePath, model, apiKey, endpoints) {
  const policyRes = await fetch(endpoints.uploadPolicyUrl(model), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
  });

  if (!policyRes.ok) {
    const errText = await policyRes.text();
    throw new Error(
      `Error obteniendo política OSS temporal (${policyRes.status}): ${errText}`
    );
  }

  const policyJson = await policyRes.json();
  const data = policyJson.data || policyJson;
  const fileName = path.basename(filePath);
  const objectKey = `${data.upload_dir}/${fileName}`;
  const buffer = await fs.readFile(filePath);
  const mime = getMimeType(filePath);

  const form = new FormData();
  form.append('OSSAccessKeyId', data.oss_access_key_id);
  form.append('Signature', data.signature);
  form.append('policy', data.policy);
  form.append('x-oss-object-acl', data.x_oss_object_acl);
  form.append('x-oss-forbid-overwrite', data.x_oss_forbid_overwrite);
  form.append('key', objectKey);
  form.append('success_action_status', '200');
  form.append('file', new Blob([buffer], { type: mime }), fileName);

  const uploadRes = await fetch(data.upload_host, {
    method: 'POST',
    body: form,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Error subiendo ${fileName} a OSS temporal (${uploadRes.status}): ${errText}`);
  }

  return `oss://${objectKey}`;
}

/**
 * Prepara las imágenes de referencia (`Image 1` = F_Intro, `Image 2` = V_Bravo_Victoria,
 * y opcionalmente `Image 3` = V_Cheyenne) según el modo configurado (`base64`, `oss` o `url`).
 * @param {ReturnType<typeof parseArgs>} opts Opciones de ejecución.
 * @param {ReturnType<typeof resolveAlibabaEndpoints>} endpoints Endpoints resueltos.
 */
async function prepareReferenceImages(opts, endpoints) {
  const specs = [
    { label: 'Image 1 (Escenario F_Intro)', path: opts.refIntro, url: opts.refIntroUrl },
    {
      label: 'Image 2 (Personajes V_Bravo_Victoria)',
      path: opts.refChars,
      url: opts.refCharsUrl,
    },
  ];

  if (opts.includeCheyenne) {
    specs.push({
      label: 'Image 3 (Vehículo V_Cheyenne)',
      path: opts.refCheyenne,
      url: opts.refCheyenneUrl,
    });
  }

  const resolved = [];

  for (const spec of specs) {
    if (opts.imageMode === 'url') {
      if (!spec.url) {
        throw new Error(
          `Modo --image-mode url requiere URL pública para ${spec.label} (usa REF_INTRO_URL / REF_CHARS_URL).`
        );
      }
      resolved.push({ label: spec.label, url: spec.url, preview: spec.url });
      continue;
    }

    // Verifica que la imagen local exista antes de continuar
    await fs.access(spec.path);

    if (opts.dryRun) {
      const stat = await fs.stat(spec.path);
      const kb = (stat.size / 1024).toFixed(1);
      resolved.push({
        label: spec.label,
        url: `<${opts.imageMode}:${path.relative(ROOT_DIR, spec.path)} (${kb} KB)>`,
        preview: `${path.relative(ROOT_DIR, spec.path)} (${kb} KB)`,
      });
      continue;
    }

    if (opts.imageMode === 'oss') {
      const ossUri = await uploadImageToTempOss(spec.path, opts.model, opts.apiKey, endpoints);
      resolved.push({ label: spec.label, url: ossUri, preview: ossUri });
      continue;
    }

    // Modo por defecto: Data URI Base64
    const encoded = await imageToDataUri(spec.path);
    const kb = (encoded.bytes / 1024).toFixed(1);
    resolved.push({
      label: spec.label,
      url: encoded.uri,
      preview: `${path.relative(ROOT_DIR, spec.path)} (${kb} KB en Base64)`,
    });
  }

  return resolved;
}

/**
 * Construye el cuerpo JSON de solicitud adaptado al modelo seleccionado de Alibaba Cloud.
 * @param {object} variant Datos de la variante parseada.
 * @param {Array<{label: string, url: string}>} refImages Referencias visuales preparadas.
 * @param {string} model Identificador del modelo.
 */
function buildSynthesisPayload(variant, refImages, model) {
  const normalizedModel = model.toLowerCase();

  // Wan 2.7 R2V: protocolo multi-referencia (`input.media`) con soporte nativo hasta 15s y audio
  if (normalizedModel.includes('wan2.7') && normalizedModel.includes('r2v')) {
    return {
      model,
      input: {
        prompt: variant.prompt,
        negative_prompt: variant.negativePrompt,
        media: refImages.map((img) => ({
          type: 'reference_image',
          url: img.url,
        })),
      },
      parameters: {
        resolution: '720P',
        ratio: '16:9',
        duration: variant.duration,
        audio: true,
        prompt_extend: false,
        watermark: false,
      },
    };
  }

  // Wan 2.6 R2V: protocolo anterior (`input.reference_urls`), duración máxima habitual de 10s
  if (normalizedModel.includes('r2v')) {
    const safeDuration = variant.duration > 10 ? 10 : variant.duration;
    if (safeDuration !== variant.duration) {
      console.warn(
        `[Aviso] El modelo ${model} suele limitar R2V a 10s; se ajusta temporalmente de ${variant.duration}s a ${safeDuration}s. Usa wan2.7-r2v para 12-15s.`
      );
    }
    return {
      model,
      input: {
        prompt: variant.prompt,
        negative_prompt: variant.negativePrompt,
        reference_urls: refImages.map((img) => img.url),
      },
      parameters: {
        size: '1280*720',
        duration: safeDuration,
        audio: true,
        prompt_extend: false,
        watermark: false,
      },
    };
  }

  // Modelos Image-to-Video (`i2v`): usan `img_url` (Image 1 como primer cuadro)
  if (normalizedModel.includes('i2v')) {
    return {
      model,
      input: {
        prompt: variant.prompt,
        negative_prompt: variant.negativePrompt,
        img_url: refImages[0].url,
      },
      parameters: {
        resolution: '720P',
        duration: variant.duration,
        audio: true,
        prompt_extend: false,
        watermark: false,
      },
    };
  }

  // Modelos Text-to-Video (`t2v`) o genéricos
  return {
    model,
    input: {
      prompt: variant.prompt,
      negative_prompt: variant.negativePrompt,
    },
    parameters: {
      size: '1280*720',
      duration: variant.duration,
      audio: true,
      prompt_extend: false,
      watermark: false,
    },
  };
}

/**
 * Valida la clave de API consultando los modelos disponibles en `/compatible-mode/v1/models`.
 * @param {string} apiKey Clave de API de Alibaba Cloud.
 * @param {ReturnType<typeof resolveAlibabaEndpoints>} endpoints Endpoints resueltos.
 */
async function checkAuth(apiKey, endpoints) {
  console.log(`Verificando credenciales contra: ${endpoints.modelsUrl}`);
  const res = await fetch(endpoints.modelsUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Fallo de autenticación (${res.status}): ${text}`);
  }

  try {
    const json = JSON.parse(text);
    const count = Array.isArray(json.data) ? json.data.length : 0;
    console.log(`Conexión exitosa. Modelos listados en workspace: ${count}`);
    if (count > 0) {
      const videoModels = json.data
        .map((m) => m.id)
        .filter((id) => /wan|video|r2v|i2v|t2v/i.test(id));
      if (videoModels.length > 0) {
        console.log(`Modelos de video detectados: ${videoModels.join(', ')}`);
      }
    }
  } catch {
    console.log('Conexión exitosa (respuesta recibida del workspace).');
  }
}

/**
 * Envía una tarea asíncrona de generación de video a Alibaba Cloud y devuelve el `task_id`.
 * @param {object} payload Cuerpo JSON del pedido.
 * @param {ReturnType<typeof parseArgs>} opts Opciones de ejecución.
 * @param {ReturnType<typeof resolveAlibabaEndpoints>} endpoints Endpoints resueltos.
 */
async function submitVideoTask(payload, opts, endpoints) {
  const targetUrl =
    opts.endpointMode === 'compatible' ? endpoints.compatibleVideoUrl : endpoints.synthesisUrl;

  const headers = {
    Authorization: `Bearer ${opts.apiKey}`,
    'Content-Type': 'application/json',
    'X-DashScope-Async': 'enable',
  };

  // Si se utilizan URIs `oss://`, DashScope requiere el encabezado de resolución OSS
  if (opts.imageMode === 'oss') {
    headers['X-DashScope-OssResourceResolve'] = 'enable';
  }

  const res = await fetch(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(async () => ({ raw: await res.text() }));
  if (!res.ok) {
    throw new Error(
      `Error HTTP ${res.status} al crear tarea en ${targetUrl}: ${JSON.stringify(data)}`
    );
  }

  const taskId = data?.output?.task_id || data?.task_id || data?.id;
  if (!taskId) {
    // Algunos endpoints compatibles pueden devolver directamente la URL del video
    const directUrl = data?.output?.video_url || data?.data?.[0]?.url || data?.video_url;
    if (directUrl) {
      return { taskId: null, directUrl };
    }
    throw new Error(`La API no devolvió task_id ni video_url: ${JSON.stringify(data)}`);
  }

  return { taskId, directUrl: null };
}

/**
 * Espera la finalización de una tarea asíncrona consultando periódicamente su estado.
 * @param {string} taskId Identificador de tarea devuelto por DashScope.
 * @param {ReturnType<typeof parseArgs>} opts Opciones de ejecución.
 * @param {ReturnType<typeof resolveAlibabaEndpoints>} endpoints Endpoints resueltos.
 */
async function pollTaskUntilDone(taskId, opts, endpoints) {
  const url = endpoints.taskUrl(taskId);

  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt++) {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
      },
    });

    const data = await res.json().catch(async () => ({ raw: await res.text() }));
    if (!res.ok) {
      throw new Error(`Error consultando tarea ${taskId} (${res.status}): ${JSON.stringify(data)}`);
    }

    const status = data?.output?.task_status || data?.status || 'UNKNOWN';
    process.stdout.write(`  [Intento ${attempt}/${MAX_POLL_ATTEMPTS}] Estado: ${status}\r`);

    if (status === 'SUCCEEDED' || status === 'COMPLETED') {
      process.stdout.write('\n');
      const videoUrl =
        data?.output?.video_url ||
        data?.output?.results?.video_url ||
        data?.output?.results?.[0]?.url ||
        data?.video_url;

      if (!videoUrl) {
        throw new Error(
          `La tarea ${taskId} terminó con éxito pero no incluye video_url: ${JSON.stringify(data)}`
        );
      }
      return videoUrl;
    }

    if (status === 'FAILED' || status === 'CANCELED' || status === 'UNKNOWN') {
      process.stdout.write('\n');
      const msg = data?.output?.message || data?.message || JSON.stringify(data);
      throw new Error(`La tarea ${taskId} falló (${status}): ${msg}`);
    }

    await new Promise((resolve) => setTimeout(resolve, opts.pollIntervalMs));
  }

  throw new Error(`Tiempo de espera agotado consultando la tarea ${taskId}.`);
}

/**
 * Descarga el archivo MP4 generado y lo guarda en disco en la ruta final.
 * @param {string} videoUrl URL temporal devuelta por la API de Alibaba Cloud.
 * @param {string} outputPath Ruta de destino en `public/videos/intro/Intro_XX.mp4`.
 */
async function downloadVideo(videoUrl, outputPath) {
  const res = await fetch(videoUrl);
  if (!res.ok) {
    throw new Error(`Error descargando video (${res.status}) desde ${videoUrl}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  await fs.writeFile(outputPath, buffer);
  return buffer.length;
}

/**
 * Punto de entrada principal del script.
 */
async function main() {
  await loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    printHelp();
    return;
  }

  const endpoints = resolveAlibabaEndpoints(opts.baseUrl, opts.customVideoEndpoint);

  if (opts.checkAuth) {
    if (!opts.apiKey) {
      throw new Error('Define ALIBABA_API_KEY (o usa --api-key) para validar credenciales.');
    }
    await checkAuth(opts.apiKey, endpoints);
    return;
  }

  if (!opts.dryRun && !opts.apiKey) {
    throw new Error(
      'Falta la API Key. Define la variable ALIBABA_API_KEY (o DASHSCOPE_API_KEY) o pasa --api-key "<tu-clave>".'
    );
  }

  // Carga las variantes desde `ai/prompts/videos/intro.md`
  const allVariants = await parsePromptsMarkdown(opts.promptsPath);
  const selectedVariants = opts.all
    ? allVariants
    : allVariants.filter((v) => opts.variants.includes(v.id));

  if (selectedVariants.length === 0) {
    throw new Error(
      `No coinciden variantes para "${opts.variants.join(',')}". Disponibles: ${allVariants
        .map((v) => v.id)
        .join(', ')}`
    );
  }

  // Garantiza la existencia de la carpeta de salida `public/videos/intro`
  await fs.mkdir(opts.outputDir, { recursive: true });

  console.log('=== Generador de Videos Intro — Plan Navidad-III-E ===');
  console.log(`URL base configurada : ${endpoints.compatibleBase}`);
  console.log(
    `Endpoint de síntesis : ${
      opts.endpointMode === 'compatible' ? endpoints.compatibleVideoUrl : endpoints.synthesisUrl
    }`
  );
  console.log(`Modelo               : ${opts.model}`);
  console.log(`Modo de imágenes     : ${opts.imageMode}`);
  console.log(`Carpeta de salida    : ${path.relative(ROOT_DIR, opts.outputDir)}`);
  console.log(`Variantes a procesar : ${selectedVariants.map((v) => `Intro_${v.id}`).join(', ')}`);

  // Prepara las imágenes de referencia (F_Intro y V_Bravo_Victoria)
  const refImages = await prepareReferenceImages(opts, endpoints);
  for (const ref of refImages) {
    console.log(`Referencia cargada   : ${ref.label} -> ${ref.preview}`);
  }
  console.log('');

  for (const variant of selectedVariants) {
    const outputPath = path.join(opts.outputDir, variant.fileName);

    // Omite archivos existentes salvo que se indique `--force`
    if (!opts.force && !opts.dryRun) {
      try {
        await fs.access(outputPath);
        console.log(`[Omitido] ${variant.fileName} ya existe. Usa --force para sobrescribir.`);
        continue;
      } catch {
        // El archivo no existe todavía; se procede a generarlo
      }
    }

    const payload = buildSynthesisPayload(variant, refImages, opts.model);
    console.log(
      `[Variante ${variant.id}] ${variant.title} (${variant.duration}s) -> ${path.relative(
        ROOT_DIR,
        outputPath
      )}`
    );

    if (opts.dryRun) {
      console.log('  [DRY-RUN] Payload preparado:');
      console.log(JSON.stringify(payload, null, 2));
      console.log('');
      continue;
    }

    const { taskId, directUrl } = await submitVideoTask(payload, opts, endpoints);
    let finalVideoUrl = directUrl;

    if (taskId) {
      console.log(`  Tarea creada: ${taskId}. Esperando renderizado en Alibaba Cloud...`);
      finalVideoUrl = await pollTaskUntilDone(taskId, opts, endpoints);
    }

    console.log(`  Descargando video en ${path.relative(ROOT_DIR, outputPath)}...`);
    const bytes = await downloadVideo(finalVideoUrl, outputPath);
    const mb = (bytes / (1024 * 1024)).toFixed(2);
    console.log(`  [OK] Guardado ${variant.fileName} (${mb} MB)\n`);
  }

  console.log('Proceso finalizado.');
}

main().catch((err) => {
  console.error(`\n[Error] ${err.message}`);
  process.exit(1);
});
