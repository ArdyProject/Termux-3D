import http from 'http';
import path from 'path';
import { spawn, type ChildProcess } from 'child_process';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { ensureTermuxWorkspace } from './server/termuxEnv.ts';
import { createProjectZipBuffer } from './server/exportZip.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type JobCategory = 'package' | 'build' | 'network' | 'compute' | 'shell' | 'idle';

function classifyCommand(comm: string, cmdline: string): { category: JobCategory; label: string; intensity: number } {
  const full = `${comm} ${cmdline}`.toLowerCase();
  if (/pkg|apt|dpkg|pip|npm|yarn|pnpm/.test(full)) {
    return { category: 'package', label: comm || 'pkg', intensity: 1.0 };
  }
  if (/make|gcc|g\+\+|clang|tsc|vite|gradle|cargo|rustc|esbuild|build/.test(full)) {
    return { category: 'build', label: comm || 'build', intensity: 1.0 };
  }
  if (/curl|wget|git|ssh|ping|nc|http|fetch/.test(full)) {
    return { category: 'network', label: comm || 'net', intensity: 0.85 };
  }
  if (/python|node|htop|top|cmatrix|find|grep|tar|zip|unzip|sl/.test(full)) {
    return { category: 'compute', label: comm || 'proc', intensity: 0.8 };
  }
  return { category: 'shell', label: comm || 'sh', intensity: 0.65 };
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const workspace = ensureTermuxWorkspace(process.cwd());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', workspace: workspace.homeDir });
  });

  app.get('/api/project.zip', async (_req, res) => {
    try {
      const zipBuffer = await createProjectZipBuffer(process.cwd());
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="termux-office-3d.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(zipBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate zip' });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/terminal') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    const bridgePath = path.resolve(process.cwd(), 'server', 'ptyBridge.py');
    const child: ChildProcess = spawn('python3', [bridgePath], {
      cwd: workspace.homeDir,
      env: {
        ...process.env,
        HOME: workspace.homeDir,
        PREFIX: workspace.prefixDir,
        TMPDIR: path.join(workspace.prefixDir, 'tmp'),
        TERMUX_RCFILE: workspace.rcFile,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        TERM_COLS: '80',
        TERM_ROWS: '24',
      },
      stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe'],
    });

    const ctrlIn = child.stdio[3] as NodeJS.WritableStream | null;
    const ctrlOut = child.stdio[4] as NodeJS.ReadableStream | null;

    let closed = false;
    let statusBuffer = '';
    let burstTimer: ReturnType<typeof setTimeout> | null = null;
    let isLongRunning = false;

    const sendJson = (obj: Record<string, unknown>) => {
      if (!closed && ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(obj));
      }
    };

    const triggerShortBurst = (cmdHint: string) => {
      if (isLongRunning) return;
      const info = classifyCommand(cmdHint, cmdHint);
      sendJson({
        type: 'activity',
        state: 'working',
        command: info.label,
        category: info.category,
        intensity: info.intensity,
        childCount: 1,
      });
      if (burstTimer) clearTimeout(burstTimer);
      burstTimer = setTimeout(() => {
        if (!isLongRunning) {
          sendJson({
            type: 'activity',
            state: 'idle',
            command: '',
            category: 'idle',
            intensity: 0,
            childCount: 0,
          });
        }
      }, 2600);
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      sendJson({ type: 'output', data: chunk.toString('utf8') });
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      sendJson({ type: 'output', data: chunk.toString('utf8') });
    });

    ctrlOut?.on('data', (chunk: Buffer) => {
      statusBuffer += chunk.toString('utf8');
      let nlIdx = statusBuffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = statusBuffer.slice(0, nlIdx).trim();
        statusBuffer = statusBuffer.slice(nlIdx + 1);
        if (line) {
          try {
            const msg = JSON.parse(line) as {
              exited?: boolean;
              code?: number;
              active?: boolean;
              comm?: string;
              cmdline?: string;
              cwd?: string;
              childCount?: number;
            };
            if (msg.exited) {
              sendJson({ type: 'exit', code: msg.code ?? 0 });
            } else {
              isLongRunning = Boolean(msg.active);
              if (msg.active) {
                if (burstTimer) clearTimeout(burstTimer);
                const info = classifyCommand(msg.comm || '', msg.cmdline || '');
                sendJson({
                  type: 'activity',
                  state: 'working',
                  command: msg.cmdline || info.label,
                  category: info.category,
                  intensity: info.intensity,
                  childCount: msg.childCount ?? 1,
                });
              } else {
                sendJson({
                  type: 'activity',
                  state: 'idle',
                  command: '',
                  category: 'idle',
                  intensity: 0,
                  childCount: 0,
                });
              }
              if (msg.cwd) {
                sendJson({ type: 'cwd', path: msg.cwd });
              }
            }
          } catch {
            // ignore malformed status line
          }
        }
        nlIdx = statusBuffer.indexOf('\n');
      }
    });

    let lineInputAccum = '';

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          data?: string;
          cols?: number;
          rows?: number;
          signal?: string;
        };
        if (msg.type === 'input' && typeof msg.data === 'string') {
          child.stdin?.write(msg.data);
          // Detect Enter to trigger responsive micro-activity on quick commands (ls, pwd, etc.)
          for (const ch of msg.data) {
            if (ch === '\r' || ch === '\n') {
              const trimmed = lineInputAccum.trim();
              if (trimmed.length > 0 && trimmed !== 'clear' && trimmed !== 'cls') {
                const firstWord = trimmed.split(/\s+/)[0] || 'sh';
                triggerShortBurst(firstWord);
              }
              lineInputAccum = '';
            } else if (ch === '\x7f' || ch === '\b') {
              lineInputAccum = lineInputAccum.slice(0, -1);
            } else if (ch.charCodeAt(0) >= 32) {
              lineInputAccum += ch;
            }
          }
        } else if (msg.type === 'resize' && ctrlIn) {
          ctrlIn.write(JSON.stringify({ type: 'resize', cols: msg.cols || 80, rows: msg.rows || 24 }) + '\n');
        } else if (msg.type === 'signal' && ctrlIn) {
          ctrlIn.write(JSON.stringify({ type: 'signal', signal: msg.signal || 'SIGINT' }) + '\n');
        }
      } catch {
        // ignore invalid messages
      }
    });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (burstTimer) clearTimeout(burstTimer);
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    };

    ws.on('close', cleanup);
    child.on('exit', (code) => {
      sendJson({ type: 'exit', code: code ?? 0 });
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Termux Office 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
