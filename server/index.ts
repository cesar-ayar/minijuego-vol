// Punto de entrada del servidor backend de Plan Navidad-III-E

import { createBackendServer } from './app.ts';
import { loadDotEnvFile, parseServerConfig } from './env.ts';

async function main(): Promise<void> {
  await loadDotEnvFile();
  const config = parseServerConfig(process.env);
  const { server, capabilities } = createBackendServer(config);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
  console.log(`[Plan Navidad-III-E] Backend escuchando en http://${displayHost}:${config.port}`);
  console.log(`  • Ranking JSON: ${config.rankingFilePath}`);
  console.log(`  • Correo SMTP:  ${capabilities.email ? 'ACTIVO' : 'no configurado (usará respaldo mailto:)'}`);
  console.log(
    `  • QR + Bucket S3: ${
      capabilities.qrS3 && config.s3
        ? `ACTIVO (bucket=${config.s3.bucket}, modo=${config.s3.urlMode})`
        : 'no configurado'
    }`
  );
  console.log(`  • Estáticos SPA:  ${config.serveStatic ? config.staticDir : 'deshabilitado'}`);

  const shutdown = (signal: string): void => {
    console.log(`\n[Plan Navidad-III-E] Recibida señal ${signal}, cerrando servidor...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[Plan Navidad-III-E] Error fatal al iniciar el backend:', error);
  process.exit(1);
});
