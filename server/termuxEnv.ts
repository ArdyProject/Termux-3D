import fs from 'fs';
import path from 'path';

export interface TermuxWorkspacePaths {
  rootDir: string;
  homeDir: string;
  prefixDir: string;
  binDir: string;
  rcFile: string;
}

const TERMUX_INFO_SCRIPT = `#!/usr/bin/env bash
echo "Termux Office 3D Environment:"
echo "  Architecture: $(uname -m)"
echo "  Kernel:       $(uname -sr)"
echo "  Prefix:       $PREFIX"
echo "  Home:         $HOME"
echo "  Shell:        $SHELL"
echo "  Node.js:      $(node -v 2>/dev/null || echo 'not found')"
echo "  Python:       $(python3 --version 2>/dev/null || echo 'not found')"
`;

const MOTD_SCRIPT = `#!/usr/bin/env bash
printf "\\e[1;36mWelcome to Termux Office 3D!\\e[0m\\n"
printf "\\e[90mCommands work in a real Linux shell. Watch the 3D office above react as jobs run.\\e[0m\\n"
printf "Try: \\e[32mpkg update\\e[0m, \\e[32mpkg install neofetch tree htop cmatrix\\e[0m, \\e[32mpython3 --version\\e[0m, \\e[32msleep 5\\e[0m\\n\\n"
`;

export function ensureTermuxWorkspace(baseDir = process.cwd()): TermuxWorkspacePaths {
  const rootDir = path.resolve(baseDir, '.termux_workspace');
  const homeDir = path.join(rootDir, 'home');
  const prefixDir = path.join(rootDir, 'usr');
  const binDir = path.join(prefixDir, 'bin');
  const dpkgDir = path.join(prefixDir, 'var', 'lib', 'dpkg');
  const listsDir = path.join(prefixDir, 'var', 'lib', 'apt', 'lists');
  const tmpDir = path.join(prefixDir, 'tmp');
  const rcFile = path.join(homeDir, '.bashrc');

  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(dpkgDir, { recursive: true });
  fs.mkdirSync(listsDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const prefixPkgJson = path.join(prefixDir, 'package.json');
  fs.writeFileSync(prefixPkgJson, JSON.stringify({ name: 'termux-prefix', type: 'commonjs' }, null, 2));

  const pkgSourcePath = path.resolve(baseDir, 'server', 'pkgCli.cjs');
  const pkgPath = path.join(binDir, 'pkg');
  fs.copyFileSync(pkgSourcePath, pkgPath);
  fs.chmodSync(pkgPath, 0o755);

  for (const alias of ['apt', 'apt-get']) {
    const aliasPath = path.join(binDir, alias);
    try { fs.unlinkSync(aliasPath); } catch {}
    fs.symlinkSync(pkgPath, aliasPath);
  }

  fs.writeFileSync(path.join(binDir, 'termux-info'), TERMUX_INFO_SCRIPT, { mode: 0o755 });
  fs.writeFileSync(path.join(binDir, 'motd'), MOTD_SCRIPT, { mode: 0o755 });

  const statusFile = path.join(dpkgDir, 'status');
  if (!fs.existsSync(statusFile)) {
    fs.writeFileSync(statusFile, '');
  }

  const bashrc = `# Termux Office 3D Shell Config
export PREFIX="${prefixDir}"
export TMPDIR="${tmpDir}"
export TERM="xterm-256color"
export COLORTERM="truecolor"
export LANG="C.UTF-8"
export PATH="${binDir}:$PATH"

alias ll='ls -la --color=auto'
alias la='ls -A --color=auto'
alias l='ls -CF --color=auto'
alias ls='ls --color=auto'
alias cls='clear'

PS1='\\[\\e[1;32m\\]\\u@termux\\[\\e[0m\\]:\\[\\e[1;36m\\]\\w\\[\\e[0m\\]\\$ '

if [ -x "${path.join(binDir, 'motd')}" ]; then
  "${path.join(binDir, 'motd')}"
fi
`;
  fs.writeFileSync(rcFile, bashrc);

  const readmePath = path.join(homeDir, 'README.txt');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      'Termux Office 3D Workspace\n==========================\nEvery command runs in a real Linux shell.\nTry: pkg list-all, pkg install neofetch, ls -la, python3 -c "print(1+1)"\n',
    );
  }

  return { rootDir, homeDir, prefixDir, binDir, rcFile };
}
