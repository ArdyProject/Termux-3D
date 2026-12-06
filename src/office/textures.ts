import * as THREE from 'three';

export function createWoodFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d2620';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const plankW = 256;
  const shades = ['#352d25', '#2f2720', '#3a3128', '#2b241d'];

  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 128;
    for (let col = -1; col < 3; col++) {
      const x = col * plankW + offset;
      const y = row * plankH;
      ctx.fillStyle = shades[(row * 3 + col + 4) % shades.length];
      ctx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);

      // Subtle wood grain streaks
      ctx.strokeStyle = 'rgba(20, 15, 10, 0.25)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        const gy = y + 8 + g * 9;
        ctx.beginPath();
        ctx.moveTo(x + 4, gy);
        ctx.bezierCurveTo(x + 80, gy + (g % 2 === 0 ? 2 : -2), x + 170, gy - 1, x + plankW - 4, gy + 1);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRugTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#27303f';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven noise
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 256, 2);
  }

  // Border frame
  ctx.strokeStyle = '#3b4a61';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 232);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DynamicScreenTexture {
  public readonly texture: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private phase = 0;

  constructor(maxAnisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 160;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;
    this.draw(false, '', 'idle');
  }

  public draw(isWorking: boolean, command: string, category: string): void {
    this.phase += 1;
    const { ctx, canvas } = this;
    ctx.fillStyle = isWorking ? '#0b131d' : '#101620';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top window chrome bar
    ctx.fillStyle = isWorking ? '#172536' : '#1a2230';
    ctx.fillRect(0, 0, canvas.width, 18);
    ctx.fillStyle = isWorking ? '#10b981' : '#64748b';
    ctx.fillRect(8, 6, 6, 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(18, 6, 6, 6);

    if (isWorking) {
      // Active code & terminal stream
      const accent =
        category === 'package'
          ? '#34d399'
          : category === 'build'
            ? '#f59e0b'
            : category === 'network'
              ? '#38bdf8'
              : '#a78bfa';

      ctx.fillStyle = accent;
      ctx.font = 'bold 12px monospace';
      const label = (command || 'running job').slice(0, 26);
      ctx.fillText(`$ ${label}`, 10, 38);

      // Animated code/log lines
      const lines = 7;
      for (let i = 0; i < lines; i++) {
        const y = 52 + i * 13;
        const w = 50 + ((i * 37 + this.phase * 23) % 155);
        ctx.fillStyle = i % 3 === 0 ? accent : 'rgba(203, 213, 225, 0.55)';
        ctx.fillRect(10, y, w, 6);
      }

      // Progress bar at bottom
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(10, 142, 236, 8);
      const prog = ((this.phase * 18) % 236);
      ctx.fillStyle = accent;
      ctx.fillRect(10, 142, Math.max(24, prog), 8);
    } else {
      // Calm ambient screensaver waves
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 8) {
        const y = 85 + Math.sin(x * 0.04 + this.phase * 0.25) * 18;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '12px sans-serif';
      ctx.fillText('IDLE · STANDBY', 78, 136);
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

export class DynamicWhiteboardTexture {
  public readonly texture: THREE.CanvasTexture;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(maxAnisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;
    this.draw(false, 'Standby');
  }

  public draw(isWorking: boolean, command: string): void {
    const { ctx, canvas } = this;
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 32; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(isWorking ? 'ACTIVE PIPELINE' : 'TEAM BOARD · IDLE', 24, 38);

    // Kanban columns
    const cols = ['QUEUE', 'RUNNING', 'DONE'];
    cols.forEach((col, i) => {
      const cx = 24 + i * 158;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(cx, 56, 144, 174);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(col, cx + 10, 76);
    });

    if (isWorking) {
      // Sticky note in RUNNING
      ctx.fillStyle = '#10b981';
      ctx.fillRect(192, 92, 124, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px monospace';
      ctx.fillText((command || 'exec').slice(0, 14), 200, 118);
      ctx.font = '11px sans-serif';
      ctx.fillText('In progress', 200, 138);
    } else {
      // Sticky notes in QUEUE and DONE
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(34, 92, 124, 48);
      ctx.fillStyle = '#0f172a';
      ctx.font = '12px sans-serif';
      ctx.fillText('Awaiting CLI cmd', 42, 120);

      ctx.fillStyle = '#a7f3d0';
      ctx.fillRect(350, 92, 124, 48);
      ctx.fillStyle = '#064e3b';
      ctx.fillText('Shell ready', 358, 120);
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
