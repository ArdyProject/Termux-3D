import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

const ZIP_PY_SCRIPT = `
import os
import stat
import sys
import zipfile

root = os.path.abspath(sys.argv[1])
out_zip = sys.argv[2]

EXCLUDE_DIRS = {
    'node_modules',
    'dist',
    '.git',
    '.termux_workspace',
    '.gradle',
    'build',
}

with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = os.path.relpath(dirpath, root)
        # Filter excluded directories in-place
        pruned = []
        for d in dirnames:
            if d in EXCLUDE_DIRS:
                continue
            pruned.append(d)
        dirnames[:] = sorted(pruned)

        for fname in sorted(filenames):
            if fname == '.DS_Store' or fname.endswith('.log'):
                continue
            if fname.startswith('.env') and fname != '.env.example':
                continue
            full_path = os.path.join(dirpath, fname)
            rel_path = os.path.join(rel_dir, fname) if rel_dir != '.' else fname
            arcname = rel_path.replace(os.sep, '/')
            try:
                st = os.stat(full_path)
                zi = zipfile.ZipInfo.from_file(full_path, arcname)
                zi.compress_type = zipfile.ZIP_DEFLATED
                zi.external_attr = (stat.S_IMODE(st.st_mode) | stat.S_IFREG) << 16
                with open(full_path, 'rb') as f:
                    zf.writestr(zi, f.read())
            except OSError:
                pass
`;

export function createProjectZipBuffer(projectRoot = process.cwd()): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const tmpZip = path.join(os.tmpdir(), `termux-office-3d-${Date.now()}-${Math.random().toString(36).slice(2)}.zip`);
    const child = spawn('python3', ['-c', ZIP_PY_SCRIPT, projectRoot, tmpZip], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let errOut = '';
    child.stderr.on('data', (chunk: Buffer) => {
      errOut += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('exit', (code) => {
      if (code !== 0) {
        try { fs.unlinkSync(tmpZip); } catch {}
        reject(new Error(`Zip export failed (code ${code}): ${errOut}`));
        return;
      }
      fs.readFile(tmpZip, (readErr, buf) => {
        try { fs.unlinkSync(tmpZip); } catch {}
        if (readErr) {
          reject(readErr);
          return;
        }
        resolve(buf);
      });
    });
  });
}
