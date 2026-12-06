import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { RotateCcw, Trash2, OctagonX } from 'lucide-react';
import type { JobCategory, OfficeActivityState } from '../types/terminal';

interface TermuxShellNativePlugin {
  startSession: (options?: { cols?: number; rows?: number }) => Promise<{ sessionId: string }>;
  writeInput: (options: { data: string }) => Promise<void>;
  resize: (options: { cols: number; rows: number }) => Promise<void>;
  sendSignal: (options: { signal: string }) => Promise<void>;
  killSession: () => Promise<void>;
  addListener: (
    eventName: 'shellOutput' | 'shellActivity' | 'shellExit',
    listenerFunc: (data: Record<string, unknown>) => void,
  ) => Promise<{ remove: () => Promise<void> }>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      TermuxShell?: TermuxShellNativePlugin;
    };
  };
}

interface TermuxTerminalProps {
  onActivityChange: (activity: OfficeActivityState) => void;
}

const EXTRA_KEYS: Array<{ label: string; seq: string; title?: string }> = [
  { label: 'ESC', seq: '\x1b' },
  { label: 'TAB', seq: '\t' },
  { label: '/', seq: '/' },
  { label: '-', seq: '-' },
  { label: 'HOME', seq: '\x1b[H' },
  { label: '↑', seq: '\x1b[A' },
  { label: '↓', seq: '\x1b[B' },
  { label: '←', seq: '\x1b[D' },
  { label: '→', seq: '\x1b[C' },
  { label: 'END', seq: '\x1b[F' },
];

export function TermuxTerminal({ onActivityChange }: TermuxTerminalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const nativeRef = useRef<TermuxShellNativePlugin | null>(null);
  const ctrlActiveRef = useRef(false);

  const [ctrlActive, setCtrlActive] = useState(false);
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [cwd, setCwd] = useState('~');
  const [sessionNonce, setSessionNonce] = useState(0);

  const sendRawInput = useCallback((rawData: string) => {
    let payload = rawData;
    if (ctrlActiveRef.current && payload.length === 1) {
      const code = payload.toUpperCase().charCodeAt(0);
      if (code >= 64 && code <= 95) {
        payload = String.fromCharCode(code - 64);
      }
      ctrlActiveRef.current = false;
      setCtrlActive(false);
    }

    if (nativeRef.current) {
      nativeRef.current.writeInput({ data: payload }).catch(() => {});
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', data: payload }));
    }
  }, []);

  const sendSignal = useCallback((signal: 'SIGINT' | 'SIGKILL') => {
    if (nativeRef.current) {
      nativeRef.current.sendSignal({ signal }).catch(() => {});
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'signal', signal }));
    }
  }, []);

  const handleClear = useCallback(() => {
    termRef.current?.clear();
    sendRawInput('\x0c');
  }, [sendRawInput]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontSize: 13.5,
      lineHeight: 1.32,
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      theme: {
        background: '#0c0f14',
        foreground: '#e2e8f0',
        cursor: '#10b981',
        cursorAccent: '#0c0f14',
        selectionBackground: 'rgba(56, 189, 248, 0.28)',
        black: '#1e293b',
        red: '#f87171',
        green: '#34d399',
        yellow: '#fbbf24',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#22d3ee',
        white: '#f1f5f9',
        brightBlack: '#64748b',
        brightRed: '#fca5a5',
        brightGreen: '#6ee7b7',
        brightYellow: '#fde68a',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#67e8f9',
        brightWhite: '#ffffff',
      },
      scrollback: 5000,
      convertEol: false,
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    const linksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(linksAddon);
    term.open(container);
    fitAddon.fit();

    termRef.current = term;
    fitRef.current = fitAddon;

    const inputDisposable = term.onData((data) => {
      sendRawInput(data);
    });

    // Determine whether running inside native Android Capacitor APK or WebSocket browser
    const capWin = window as CapacitorWindow;
    const nativePlugin = capWin.Capacitor?.isNativePlatform?.()
      ? capWin.Capacitor?.Plugins?.TermuxShell
      : undefined;

    let ws: WebSocket | null = null;
    const listenerRemovers: Array<() => Promise<void>> = [];
    let closed = false;

    const syncSize = () => {
      try {
        fitAddon.fit();
        const cols = term.cols || 80;
        const rows = term.rows || 24;
        if (nativePlugin) {
          nativePlugin.resize({ cols, rows }).catch(() => {});
        } else if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', cols, rows }));
        }
      } catch {
        // ignore fit errors during unmount
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(syncSize);
    });
    resizeObserver.observe(container);

    if (nativePlugin) {
      nativeRef.current = nativePlugin;
      setConnState('connecting');

      (async () => {
        try {
          const outSub = await nativePlugin.addListener('shellOutput', (ev) => {
            if (typeof ev.data === 'string') {
              term.write(ev.data);
            }
          });
          const actSub = await nativePlugin.addListener('shellActivity', (ev) => {
            onActivityChange({
              state: ev.state === 'working' ? 'working' : 'idle',
              command: String(ev.command || ''),
              category: (ev.category as JobCategory) || 'idle',
              intensity: Number(ev.intensity || 0),
              childCount: Number(ev.childCount || 0),
            });
            if (typeof ev.cwd === 'string' && ev.cwd) {
              setCwd(ev.cwd);
            }
          });
          const exitSub = await nativePlugin.addListener('shellExit', (ev) => {
            term.writeln(`\r\n\x1b[33m[Shell exited with code ${ev.code ?? 0}]\x1b[0m`);
            setConnState('disconnected');
            onActivityChange({ state: 'idle', command: '', category: 'idle', intensity: 0, childCount: 0 });
          });

          listenerRemovers.push(outSub.remove, actSub.remove, exitSub.remove);
          await nativePlugin.startSession({ cols: term.cols || 80, rows: term.rows || 24 });
          if (!closed) {
            setConnState('connected');
            syncSize();
            term.focus();
          }
        } catch (err) {
          term.writeln(`\r\n\x1b[31mNative shell failed to start: ${String(err)}\x1b[0m`);
          setConnState('disconnected');
        }
      })();
    } else {
      nativeRef.current = null;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/terminal`;
      setConnState('connecting');

      ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (closed) return;
        setConnState('connected');
        syncSize();
        term.focus();
      };

      ws.onmessage = (event) => {
        if (closed) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            state?: 'idle' | 'working';
            command?: string;
            category?: JobCategory;
            intensity?: number;
            childCount?: number;
            path?: string;
            code?: number;
          };
          if (msg.type === 'output' && typeof msg.data === 'string') {
            term.write(msg.data);
          } else if (msg.type === 'activity') {
            onActivityChange({
              state: msg.state === 'working' ? 'working' : 'idle',
              command: msg.command || '',
              category: msg.category || 'idle',
              intensity: msg.intensity ?? 0,
              childCount: msg.childCount ?? 0,
            });
          } else if (msg.type === 'cwd' && msg.path) {
            setCwd(msg.path);
          } else if (msg.type === 'exit') {
            term.writeln(`\r\n\x1b[33m[Process exited with code ${msg.code ?? 0}]\x1b[0m`);
            setConnState('disconnected');
            onActivityChange({ state: 'idle', command: '', category: 'idle', intensity: 0, childCount: 0 });
          }
        } catch {
          // ignore invalid frames
        }
      };

      ws.onerror = () => {
        if (!closed) setConnState('disconnected');
      };

      ws.onclose = () => {
        if (!closed) {
          setConnState('disconnected');
          onActivityChange({ state: 'idle', command: '', category: 'idle', intensity: 0, childCount: 0 });
        }
      };
    }

    return () => {
      closed = true;
      inputDisposable.dispose();
      resizeObserver.disconnect();
      if (ws) {
        ws.close();
        wsRef.current = null;
      }
      if (nativePlugin) {
        listenerRemovers.forEach((fn) => fn().catch(() => {}));
        nativePlugin.killSession().catch(() => {});
        nativeRef.current = null;
      }
      term.dispose();
      termRef.current = null;
    };
  }, [sessionNonce, onActivityChange, sendRawInput]);

  return (
    <div className="flex flex-col w-full h-full bg-[#0c0f14] min-h-0">
      {/* Compact Terminal Header & Quick Actions */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 bg-[#10151e] text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-slate-200 whitespace-nowrap">Termux CLI</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-termux text-[11px] text-slate-400 truncate max-w-[260px]" title={cwd}>
            {cwd}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[11px] font-medium mr-1 whitespace-nowrap ${
              connState === 'connected'
                ? 'text-emerald-400'
                : connState === 'connecting'
                  ? 'text-amber-300'
                  : 'text-rose-400'
            }`}
          >
            {connState === 'connected' ? 'Terhubung' : connState === 'connecting' ? 'Menghubungkan' : 'Terputus'}
          </span>

          <button
            type="button"
            onClick={() => sendSignal('SIGINT')}
            title="Kirim Ctrl+C (SIGINT)"
            className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            <OctagonX className="w-3.5 h-3.5 text-amber-400" />
            <span>Ctrl+C</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            title="Bersihkan layar"
            className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={() => setSessionNonce((n) => n + 1)}
            title="Mulai ulang sesi shell"
            className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Main Xterm.js Canvas Area */}
      <div
        ref={containerRef}
        onClick={() => termRef.current?.focus()}
        className="flex-1 min-h-0 w-full px-2 py-1.5 overflow-hidden cursor-text"
      />

      {/* Termux Extra Keys Bar (Touch & Desktop Accessible) */}
      <div className="flex items-center gap-1 px-2 py-1 border-t border-white/10 bg-[#10151e] overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => {
            const next = !ctrlActiveRef.current;
            ctrlActiveRef.current = next;
            setCtrlActive(next);
            termRef.current?.focus();
          }}
          className={`px-2.5 py-1 rounded text-[11px] font-mono-termux font-medium whitespace-nowrap shrink-0 transition-colors ${
            ctrlActive
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          CTRL
        </button>

        {EXTRA_KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => {
              sendRawInput(k.seq);
              termRef.current?.focus();
            }}
            className="px-2.5 py-1 rounded bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white text-[11px] font-mono-termux font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}
