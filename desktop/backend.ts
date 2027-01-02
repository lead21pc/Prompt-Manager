// Loaded by Electron's bundled Node runtime, never by the renderer.
process.env.PROMPT_MANAGER_NO_LISTEN = '1';
let server: import('node:http').Server | undefined;
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => process.exit(1), 3000);
  if (!server) process.exit(0);
  server.close(() => {
    clearTimeout(deadline);
    process.exit(0);
  });
  server.closeAllConnections();
}
process.parentPort.on('message', event => {
  if (event.data === 'shutdown') stop();
});
process.on('SIGTERM', stop);
async function start() {
  // The sample plugin sits next to the app's files.
  if (process.env.PROMPT_MANAGER_ASSETS)
    process.env.PROMPT_MANAGER_APP ??= (await import('node:path')).dirname(process.env.PROMPT_MANAGER_ASSETS);
  const { startServer } = await import('../server');
  server = await startServer({
    port: Number(process.env.PROMPT_MANAGER_PORT),
    distPath: process.env.PROMPT_MANAGER_ASSETS,
    source: process.env.PROMPT_MANAGER_ASSETS && (await import('node:path')).dirname(process.env.PROMPT_MANAGER_ASSETS),
  });
  const address = server.address() as import('node:net').AddressInfo;
  process.parentPort.postMessage({ type: 'ready', port: address.port });
}
start().catch(error => {
  // Never forward arbitrary provider errors, headers or document content to logs.
  process.parentPort.postMessage({ type: 'failure', code: error?.code === 'EADDRINUSE' ? 'EADDRINUSE' : 'STARTUP' });
  process.exitCode = 1;
});
