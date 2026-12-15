// Astro merges CLI options before this hook. Static preview skips Vite plugins.
export function loopback(ports) {
  return {
    name: 'loopback-only',
    hooks: {
      'astro:config:setup'({ command, updateConfig }) {
        // The Node adapter embeds build-time server defaults in the bundle.
        if (command !== 'dev' && command !== 'preview') return;
        // Node preview reads HOST before the Astro config.
        if (command === 'preview') process.env.HOST = '127.0.0.1';
        updateConfig({ server: { host: '127.0.0.1', port: ports[0] } });
      },
      'astro:config:done'({ command, config: { server, vite } }) {
        if (command === 'build' || command === 'sync') return;
        if (server.host !== '127.0.0.1' || !ports.includes(server.port)) {
          throw new Error('Use a configured loopback address and port.');
        }
        for (const listener of [vite.server, vite.preview]) {
          if (!listener?.strictPort || (listener.host && listener.host !== server.host) ||
              (listener.port != null && listener.port !== server.port) ||
              listener.middlewareMode || listener.hmr || listener.ws) {
            throw new Error('Use strict loopback listeners without separate sockets.');
          }
        }
      },
    },
  };
}
