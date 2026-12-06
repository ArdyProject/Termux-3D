import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, GripHorizontal } from 'lucide-react';
import { OfficeViewport } from './components/OfficeViewport';
import { TermuxTerminal } from './components/TermuxTerminal';
import type { OfficeActivityState } from './types/terminal';

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const [topPercent, setTopPercent] = useState(48);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [activity, setActivity] = useState<OfficeActivityState>({
    state: 'idle',
    command: '',
    category: 'idle',
    intensity: 0,
    childCount: 0,
  });

  const handleActivityChange = useCallback((next: OfficeActivityState) => {
    setActivity(next);
  }, []);

  const handleDownloadZip = useCallback(async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    setZipError(null);
    try {
      const response = await fetch('/api/project.zip', { cache: 'no-store' });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/zip')) {
        throw new Error('Respon bukan file ZIP valid');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'termux-office-3d.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Gagal unduh ZIP');
      setTimeout(() => setZipError(null), 4000);
    } finally {
      setDownloadingZip(false);
    }
  }, [downloadingZip]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const pct = Math.min(76, Math.max(22, (relY / rect.height) * 100));
      setTopPercent(pct);
    };

    const onPointerUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <div ref={containerRef} className="flex flex-col w-screen h-dvh overflow-hidden bg-[#0b0e14]">
      {/* Top Half: 3D Office Visualization */}
      <section
        aria-label="Kantor 3D"
        style={{ height: `${topPercent}%` }}
        className="w-full min-h-[160px] shrink-0 overflow-hidden"
      >
        <OfficeViewport activity={activity} />
      </section>

      {/* Precision Split Divider Bar */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Ubah ukuran layar kantor 3D dan terminal"
        onPointerDown={() => {
          draggingRef.current = true;
          document.body.style.cursor = 'row-resize';
        }}
        className="flex items-center justify-between px-3 h-7 bg-[#141a24] border-y border-white/10 cursor-row-resize select-none shrink-0 touch-none"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setTopPercent(48)}
            className="px-2 py-0.5 rounded text-[10px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            50 / 50
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setTopPercent(68)}
            className="px-2 py-0.5 rounded text-[10px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            Fokus 3D
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setTopPercent(28)}
            className="px-2 py-0.5 rounded text-[10px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            Fokus CLI
          </button>
        </div>

        <GripHorizontal className="w-4 h-4 text-slate-500 hidden sm:block" />

        <div className="flex items-center gap-2">
          {zipError && (
            <span className="text-[10px] text-rose-400 whitespace-nowrap">{zipError}</span>
          )}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleDownloadZip}
            disabled={downloadingZip}
            className="flex items-center gap-1 rounded bg-emerald-600/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-600/30 hover:text-emerald-200 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>{downloadingZip ? 'Menyiapkan...' : 'Download .zip'}</span>
          </button>
          <span className="text-[10px] font-mono-termux text-slate-400 whitespace-nowrap">
            {Math.round(topPercent)}% / {Math.round(100 - topPercent)}%
          </span>
        </div>
      </div>

      {/* Bottom Half: Real Termux CLI */}
      <section aria-label="Termux CLI" className="flex-1 min-h-0 w-full overflow-hidden">
        <TermuxTerminal onActivityChange={handleActivityChange} />
      </section>
    </div>
  );
}
