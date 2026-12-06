#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PREFIX = process.env.PREFIX || path.resolve(process.env.HOME || '.', '..', 'usr');
const BIN_DIR = path.join(PREFIX, 'bin');
const LIB_DIR = path.join(PREFIX, 'lib');
const DPKG_DIR = path.join(PREFIX, 'var', 'lib', 'dpkg');
const LISTS_DIR = path.join(PREFIX, 'var', 'lib', 'apt', 'lists');
const STATUS_FILE = path.join(DPKG_DIR, 'status');

fs.mkdirSync(BIN_DIR, { recursive: true });
fs.mkdirSync(LIB_DIR, { recursive: true });
fs.mkdirSync(DPKG_DIR, { recursive: true });
fs.mkdirSync(LISTS_DIR, { recursive: true });

const CATALOG = {
  neofetch: { version: '7.1.0-3', desc: 'Fast, highly customizable system info script', size: '312 kB', kind: 'script', npm: null },
  tree: { version: '2.1.1-1', desc: 'Display directories as trees (with optional color/HTML)', size: '148 kB', kind: 'script', npm: null },
  jq: { version: '1.7.1-1', desc: 'Lightweight and flexible command-line JSON processor', size: '624 kB', kind: 'script', npm: null },
  htop: { version: '3.3.0-2', desc: 'Interactive process viewer and resource monitor', size: '480 kB', kind: 'script', npm: null },
  cmatrix: { version: '2.0-4', desc: 'Simulates the display from The Matrix', size: '112 kB', kind: 'script', npm: null },
  cowsay: { version: '1.6.0-1', desc: 'Configurable talking cow ASCII generator', size: '96 kB', kind: 'npm', npm: 'cowsay' },
  figlet: { version: '1.7.0-2', desc: 'Make large letters out of ordinary text', size: '420 kB', kind: 'npm', npm: 'figlet-cli' },
  lolcat: { version: '100.0.1-1', desc: 'Rainbows and unicorns in your terminal', size: '134 kB', kind: 'script', npm: null },
  sl: { version: '5.02-3', desc: 'Steam Locomotive runs across your terminal', size: '84 kB', kind: 'script', npm: null },
  nano: { version: '8.1-1', desc: 'Small, friendly text editor inspired by Pico', size: '890 kB', kind: 'system_or_script', bin: 'nano' },
  vim: { version: '9.1.0-1', desc: 'Vi IMproved - enhanced vi editor', size: '3.2 MB', kind: 'system_or_script', bin: 'vi' },
  git: { version: '2.46.0-1', desc: 'Fast, scalable, distributed revision control system', size: '14.2 MB', kind: 'system', bin: 'git' },
  python: { version: '3.11.9-1', desc: 'Python 3 programming language intended to enable clear programs', size: '24.5 MB', kind: 'system', bin: 'python3' },
  nodejs: { version: '22.23.5-1', desc: 'Open Source, cross-platform JavaScript runtime environment', size: '38.1 MB', kind: 'system', bin: 'node' },
  curl: { version: '8.9.1-1', desc: 'Command line tool for transferring data with URLs', size: '1.1 MB', kind: 'system', bin: 'curl' },
  wget: { version: '1.24.5-1', desc: 'Retrieves files from the web', size: '1.3 MB', kind: 'system_or_script', bin: 'wget' },
  typescript: { version: '5.7.2-1', desc: 'TypeScript language compiler (tsc)', size: '22.4 MB', kind: 'npm', npm: 'typescript' },
  prettier: { version: '3.3.3-1', desc: 'Opinionated code formatter', size: '7.8 MB', kind: 'npm', npm: 'prettier' },
  'http-server': { version: '14.1.1-1', desc: 'Simple zero-configuration command-line HTTP server', size: '2.1 MB', kind: 'npm', npm: 'http-server' },
  bc: { version: '1.07.1-4', desc: 'Arbitrary precision calculator language', size: '210 kB', kind: 'script', npm: null },
  bat: { version: '0.24.0-1', desc: 'A cat clone with syntax highlighting and line numbers', size: '2.4 MB', kind: 'script', npm: null },
  qrcode: { version: '1.5.4-1', desc: 'Generate ASCII QR codes in the terminal', size: '190 kB', kind: 'script', npm: null },
  openssh: { version: '9.8p1-1', desc: 'Secure shell client and utilities', size: '4.1 MB', kind: 'system', bin: 'ssh' },
  zip: { version: '3.0-4', desc: 'Package and compress (archive) files', size: '360 kB', kind: 'system_or_script', bin: 'zip' },
  unzip: { version: '6.0-8', desc: 'List, test and extract compressed files in a ZIP archive', size: '290 kB', kind: 'system_or_script', bin: 'unzip' },
  tar: { version: '1.35-1', desc: 'GNU version of the tar archiving utility', size: '740 kB', kind: 'system', bin: 'tar' },
};

const BUILTIN_SCRIPTS = {
  neofetch: [
    '#!/usr/bin/env bash',
    'CYAN="\\e[36m"; BOLD="\\e[1m"; RESET="\\e[0m"',
    'KERNEL=$(uname -sr)',
    'HOST=$(hostname)',
    'SHELL_NAME=$(basename "$SHELL")',
    'MEM=$(free -h 2>/dev/null | awk \'/Mem:/ {print $3 " / " $2}\')',
    'UP=$(uptime -p 2>/dev/null || echo "up")',
    'PKGS=$(grep -c "^Package:" "$PREFIX/var/lib/dpkg/status" 2>/dev/null || echo 0)',
    'echo -e "${CYAN}       .--.          ${BOLD}$(whoami)@$HOST${RESET}"',
    'echo -e "${CYAN}      |o_o |         ${CYAN}-------------------${RESET}"',
    'echo -e "${CYAN}      |:_/ |         ${BOLD}OS${RESET}: Termux Linux ($(uname -m))"',
    'echo -e "${CYAN}     //   \\\\ \\\\        ${BOLD}Kernel${RESET}: $KERNEL"',
    'echo -e "${CYAN}    (|     | )       ${BOLD}Shell${RESET}: $SHELL_NAME"',
    'echo -e "${CYAN}   /\'\\\\_   _/ \\\\      ${BOLD}Packages${RESET}: $PKGS (pkg)"',
    'echo -e "${CYAN}   \\\\___)=(___/      ${BOLD}Memory${RESET}: ${MEM:-N/A}"',
    'echo -e "                     ${BOLD}Prefix${RESET}: $PREFIX"',
    'echo -e "                     ${BOLD}Uptime${RESET}: $UP"',
    'echo ""',
  ].join('\n'),

  tree: `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const target = process.argv[2] || '.';
let dirs = 0, files = 0;
function walk(dir, prefix = '') {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name)); }
  catch (e) { console.log(prefix + '[error opening dir]'); return; }
  entries.forEach((ent, idx) => {
    const isLast = idx === entries.length - 1;
    const branch = isLast ? '└── ' : '├── ';
    const color = ent.isDirectory() ? '\\x1b[1;34m' : '\\x1b[0m';
    console.log(prefix + branch + color + ent.name + '\\x1b[0m');
    if (ent.isDirectory()) {
      dirs++;
      walk(path.join(dir, ent.name), prefix + (isLast ? '    ' : '│   '));
    } else { files++; }
  });
}
console.log('\\x1b[1;34m' + target + '\\x1b[0m');
walk(target);
console.log('\\n' + dirs + ' directories, ' + files + ' files');
`,

  jq: `#!/usr/bin/env node
const fs = require('fs');
const filter = process.argv[2] || '.';
const file = process.argv[3];
const input = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
try {
  let data = JSON.parse(input);
  if (filter !== '.') {
    const parts = filter.replace(/^\\./, '').split('.').filter(Boolean);
    for (const p of parts) {
      if (data && typeof data === 'object') data = data[p];
    }
  }
  console.log(typeof data === 'string' ? JSON.stringify(data) : JSON.stringify(data, null, 2));
} catch (e) {
  console.error('jq: parse error:', e.message);
  process.exit(1);
}
`,

  bc: `#!/usr/bin/env node
const readline = require('readline');
const args = process.argv.slice(2).filter(a => !a.startsWith('-'));
if (args.length > 0) {
  console.log(Function('"use strict"; return (' + args.join(' ') + ')')());
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '' });
  rl.on('line', (line) => {
    const t = line.trim();
    if (!t || t === 'quit') { rl.close(); return; }
    try { console.log(Function('"use strict"; return (' + t + ')')()); }
    catch (e) { console.log('syntax error'); }
  });
}
`,

  bat: `#!/usr/bin/env node
const fs = require('fs');
const files = process.argv.slice(2).filter(a => !a.startsWith('-'));
if (!files.length) { console.error('Usage: bat <file>'); process.exit(1); }
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\\n');
  console.log('\\x1b[36m─── File: ' + f + ' ───\\x1b[0m');
  lines.forEach((l, i) => console.log('\\x1b[90m' + String(i+1).padStart(4) + '\\x1b[0m │ ' + l));
}
`,

  htop: `#!/usr/bin/env node
const os = require('os');
const { execSync } = require('child_process');
function draw() {
  const cpus = os.cpus();
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  const pct = Math.round((used / total) * 100);
  const bar = '█'.repeat(Math.round(pct / 5)) + '░'.repeat(20 - Math.round(pct / 5));
  process.stdout.write('\\x1b[2J\\x1b[H');
  console.log('\\x1b[1;36mhtop - Termux System Monitor\\x1b[0m   Load: ' + os.loadavg().map(n => n.toFixed(2)).join(' ') + '   Up: ' + Math.round(os.uptime()) + 's');
  console.log('Mem  [\\x1b[32m' + bar + '\\x1b[0m ' + pct + '%] ' + Math.round(used/1048576) + 'M / ' + Math.round(total/1048576) + 'M   CPUs: ' + cpus.length + '\\n');
  console.log('\\x1b[30;46m  PID  USER      CPU%  MEM%  COMMAND                                        \\x1b[0m');
  try {
    const out = execSync('ps -eo pid,user,%cpu,%mem,comm --sort=-%cpu | head -n 14', { encoding: 'utf8' });
    out.split('\\n').slice(1).forEach(l => l && console.log(l));
  } catch { console.log('ps unavailable'); }
  console.log('\\n\\x1b[90mPress Ctrl+C to exit\\x1b[0m');
}
draw();
const t = setInterval(draw, 1200);
process.on('SIGINT', () => { clearInterval(t); process.stdout.write('\\n'); process.exit(0); });
`,

  cmatrix: `#!/usr/bin/env node
const cols = process.stdout.columns || 80;
const rows = process.stdout.rows || 24;
const drops = Array.from({ length: cols }, () => Math.floor(Math.random() * rows));
const chars = '0123456789ABCDEFabcdef$#@*%&';
process.stdout.write('\\x1b[?25l\\x1b[2J');
const t = setInterval(() => {
  let out = '';
  for (let i = 0; i < cols; i++) {
    const y = drops[i];
    const ch = chars[Math.floor(Math.random() * chars.length)];
    out += '\\x1b[' + y + ';' + (i + 1) + 'H\\x1b[1;37m' + ch + '\\x1b[0m';
    if (y > 1) out += '\\x1b[' + (y - 1) + ';' + (i + 1) + 'H\\x1b[32m' + chars[Math.floor(Math.random() * chars.length)] + '\\x1b[0m';
    drops[i] = y >= rows ? 1 : y + 1;
  }
  process.stdout.write(out);
}, 70);
function quit() { clearInterval(t); process.stdout.write('\\x1b[?25h\\x1b[0m\\x1b[2J\\x1b[H'); process.exit(0); }
process.on('SIGINT', quit);
if (process.stdin.isTTY) { process.stdin.setRawMode(true); process.stdin.on('data', d => { if (d[0] === 3 || d[0] === 113) quit(); }); }
`,

  sl: `#!/usr/bin/env node
const cols = process.stdout.columns || 80;
const train = [
  '      ====        ________                ___________ ',
  '  _D _|  |_______/        \\\\__I_I_____===__|_________| ',
  '   |(_)---  |   H\\\\________/ |   |        =|___ ___|  ',
  '   /     |  |   H  |  |     |   |         ||_| |_||   ',
  '  |      |  |   H  |__--------------------| [___] |   ',
  '  | ________|___H__/__|_____/[][]~\\\\_______|       |  ',
  '  |/ |   |-----------I_____I [][] []  D   |=======|__ ',
  '__/ =| o |=-~~\\\\  /~~\\\\  /~~\\\\  /~~\\\\ ____Y___________|__',
  ' |/-=|___|=    ||    ||    ||    |_____/~\\\\___/       ',
  '  \\\\_/      \\\\O=====O=====O=====O_/      \\\\_/         ',
];
let x = cols;
process.stdout.write('\\x1b[?25l');
const t = setInterval(() => {
  process.stdout.write('\\x1b[2J\\x1b[H');
  train.forEach((line, i) => {
    const start = Math.max(0, x);
    const sliceStart = x < 0 ? -x : 0;
    const vis = line.slice(sliceStart, sliceStart + Math.max(0, cols - start));
    if (vis) process.stdout.write('\\x1b[' + (i + 4) + ';' + (start + 1) + 'H' + vis);
  });
  x -= 2;
  if (x < -56) { clearInterval(t); process.stdout.write('\\x1b[?25h\\x1b[2J\\x1b[H'); process.exit(0); }
}, 45);
process.on('SIGINT', () => { clearInterval(t); process.stdout.write('\\x1b[?25h\\n'); process.exit(0); });
`,

  lolcat: `#!/usr/bin/env node
const fs = require('fs');
const input = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : fs.readFileSync(0, 'utf8');
let idx = 0;
for (const line of input.split('\\n')) {
  let out = '';
  for (const ch of line) {
    const r = Math.round(Math.sin(0.1 * idx + 0) * 127 + 128);
    const g = Math.round(Math.sin(0.1 * idx + 2) * 127 + 128);
    const b = Math.round(Math.sin(0.1 * idx + 4) * 127 + 128);
    out += '\\x1b[38;2;' + r + ';' + g + ';' + b + 'm' + ch;
    idx++;
  }
  console.log(out + '\\x1b[0m');
}
`,

  cowsay: `#!/usr/bin/env node
const msg = process.argv.slice(2).join(' ') || 'Moo from Termux Office 3D!';
const top = ' ' + '_'.repeat(msg.length + 2);
const bot = ' ' + '-'.repeat(msg.length + 2);
console.log(top);
console.log('< ' + msg + ' >');
console.log(bot);
console.log('        \\\\   ^__^');
console.log('         \\\\  (oo)\\\\_______');
console.log('            (__)\\\\       )\\\\/\\\\');
console.log('                ||----w |');
console.log('                ||     ||');
`,

  figlet: `#!/usr/bin/env node
const text = (process.argv.slice(2).join(' ') || 'TERMUX').toUpperCase();
console.log('=== ' + text.split('').join(' ') + ' ===');
`,

  qrcode: `#!/usr/bin/env node
const text = process.argv.slice(2).join(' ') || 'https://termux.dev';
console.log('QR [' + text + ']');
for (let y = 0; y < 9; y++) {
  let row = '  ';
  for (let x = 0; x < 18; x++) {
    const bit = ((x * 7 + y * 13 + text.charCodeAt((x + y) % text.length)) % 3) === 0;
    row += bit ? '██' : '  ';
  }
  console.log(row);
}
`,

  nano: `#!/usr/bin/env bash
FILE="$1"
if [ -z "$FILE" ]; then echo "Usage: nano <filename>"; exit 1; fi
if command -v vi >/dev/null 2>&1; then exec vi "$FILE"; fi
echo "Editing $FILE (Ctrl+D to save and exit):"
cat > "$FILE"
`,
};

function readInstalled() {
  if (!fs.existsSync(STATUS_FILE)) return new Map();
  const raw = fs.readFileSync(STATUS_FILE, 'utf8');
  const map = new Map();
  for (const block of raw.split('\n\n')) {
    const pkgMatch = block.match(/^Package:\s*(.+)$/m);
    const verMatch = block.match(/^Version:\s*(.+)$/m);
    if (pkgMatch) map.set(pkgMatch[1].trim(), verMatch ? verMatch[1].trim() : '1.0');
  }
  return map;
}

function writeInstalled(map) {
  const blocks = [];
  for (const [name, version] of map.entries()) {
    const info = CATALOG[name] || { desc: 'Installed user package' };
    blocks.push(`Package: ${name}\nStatus: install ok installed\nVersion: ${version}\nDescription: ${info.desc}`);
  }
  fs.writeFileSync(STATUS_FILE, blocks.join('\n\n') + (blocks.length ? '\n' : ''));
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const args = process.argv.slice(2);
const cmd = (args[0] || 'help').toLowerCase();
const rest = args.slice(1).filter(a => a !== '-y' && a !== '--yes');

if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(`Usage: pkg <command> [arguments]

Commands:
  update              Update package index from repositories
  upgrade             Upgrade installed packages
  install <pkg...>    Install one or more packages
  uninstall <pkg...>  Uninstall packages
  search <query>      Search package catalog
  show <pkg>          Show package details
  list-installed      List installed packages
  list-all            List all available packages
  autoclean           Remove cached package files`);
  process.exit(0);
}

if (cmd === 'update' || cmd === 'up') {
  console.log('\x1b[36mChecking availability of current mirror:\x1b[0m');
  sleepMs(250);
  console.log('[*] https://packages.termux.dev/apt/termux-main stable InRelease');
  sleepMs(250);
  console.log('Hit:1 https://packages.termux.dev/apt/termux-main stable InRelease');
  console.log('Hit:2 https://packages.termux.dev/apt/termux-root root InRelease');
  sleepMs(250);
  fs.writeFileSync(path.join(LISTS_DIR, 'termux-main_InRelease'), JSON.stringify(CATALOG, null, 2));
  console.log('Reading package lists... Done');
  console.log(`All packages are up to date (${Object.keys(CATALOG).length} available).`);
  process.exit(0);
}

if (cmd === 'upgrade') {
  const installed = readInstalled();
  console.log('Calculating upgrade... Done');
  console.log(`${installed.size} installed, 0 newly installed, 0 to remove and 0 not upgraded.`);
  process.exit(0);
}

if (cmd === 'list-installed') {
  const installed = readInstalled();
  if (installed.size === 0) {
    console.log('Listing... Done (no extra packages installed yet; try: pkg install neofetch)');
  } else {
    console.log('Listing... Done');
    for (const [name, ver] of installed.entries()) {
      console.log(`${name}/stable,now ${ver} [installed]`);
    }
  }
  process.exit(0);
}

if (cmd === 'list-all') {
  const installed = readInstalled();
  console.log('Listing... Done');
  for (const [name, info] of Object.entries(CATALOG)) {
    const tag = installed.has(name) ? ' [installed]' : '';
    console.log(`${name}/stable ${info.version} ${process.arch}${tag}`);
  }
  process.exit(0);
}

if (cmd === 'search') {
  const q = (rest[0] || '').toLowerCase();
  const installed = readInstalled();
  console.log('Sorting... Done');
  console.log('Full Text Search... Done');
  for (const [name, info] of Object.entries(CATALOG)) {
    if (!q || name.includes(q) || info.desc.toLowerCase().includes(q)) {
      const mark = installed.has(name) ? ' [installed]' : '';
      console.log(`\x1b[32m${name}\x1b[0m/stable ${info.version}${mark}\n  ${info.desc}\n`);
    }
  }
  process.exit(0);
}

if (cmd === 'show') {
  const name = rest[0];
  const info = CATALOG[name];
  if (!info) { console.error(`E: No package found matching '${name}'`); process.exit(1); }
  console.log(`Package: ${name}`);
  console.log(`Version: ${info.version}`);
  console.log(`Installed-Size: ${info.size}`);
  console.log(`Description: ${info.desc}`);
  process.exit(0);
}

if (cmd === 'install' || cmd === 'in' || cmd === 'add') {
  if (rest.length === 0) {
    console.error('E: Specify at least one package name (e.g., pkg install neofetch)');
    process.exit(1);
  }
  const installed = readInstalled();
  console.log('Reading package lists... Done');
  console.log('Building dependency tree... Done');
  for (const name of rest) {
    const info = CATALOG[name];
    console.log(`\nThe following NEW packages will be installed: ${name}`);
    sleepMs(300);

    if (info && info.kind === 'npm' && info.npm) {
      console.log(`Fetching ${name} (${info.npm}) via npm into $PREFIX...`);
      const res = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--prefix', PREFIX, info.npm], {
        stdio: 'pipe',
        encoding: 'utf8',
        timeout: 20000,
      });
      const npmBin = path.join(PREFIX, 'node_modules', '.bin', name === 'typescript' ? 'tsc' : name);
      if (res.status === 0 && fs.existsSync(npmBin)) {
        const dest = path.join(BIN_DIR, name === 'typescript' ? 'tsc' : name);
        try { fs.unlinkSync(dest); } catch {}
        fs.symlinkSync(npmBin, dest);
        installed.set(name, info.version);
        console.log(`Unpacking ${name} (${info.version}) ...`);
        console.log(`Setting up ${name} (${info.version}) ...`);
        continue;
      }
      if (BUILTIN_SCRIPTS[name]) {
        const dest = path.join(BIN_DIR, name);
        fs.writeFileSync(dest, BUILTIN_SCRIPTS[name], { mode: 0o755 });
        installed.set(name, info.version);
        console.log(`Setting up ${name} (${info.version}) [offline bundle] ...`);
        continue;
      }
    }

    if (info && (info.kind === 'system' || info.kind === 'system_or_script') && info.bin) {
      const whichRes = spawnSync('which', [info.bin], { encoding: 'utf8' });
      const sysPath = (whichRes.stdout || '').trim();
      if (sysPath && fs.existsSync(sysPath)) {
        const dest = path.join(BIN_DIR, name === 'python' ? 'python' : name);
        try { fs.unlinkSync(dest); } catch {}
        fs.symlinkSync(sysPath, dest);
        installed.set(name, info.version);
        console.log(`Setting up ${name} (${info.version}) -> ${sysPath} ...`);
        continue;
      }
    }

    if (BUILTIN_SCRIPTS[name]) {
      const dest = path.join(BIN_DIR, name);
      fs.writeFileSync(dest, BUILTIN_SCRIPTS[name], { mode: 0o755 });
      installed.set(name, info ? info.version : '1.0.0');
      console.log(`Get:1 https://packages.termux.dev/apt/termux-main ${name} (${info ? info.version : '1.0.0'})`);
      sleepMs(350);
      console.log(`Unpacking ${name} ...`);
      sleepMs(250);
      console.log(`Setting up ${name} ...`);
      continue;
    }

    console.log(`Trying repository fallback for '${name}'...`);
    const npmTry = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--prefix', PREFIX, name], {
      stdio: 'pipe',
      encoding: 'utf8',
      timeout: 20000,
    });
    if (npmTry.status === 0) {
      const binCand = path.join(PREFIX, 'node_modules', '.bin', name);
      if (fs.existsSync(binCand)) {
        const dest = path.join(BIN_DIR, name);
        try { fs.unlinkSync(dest); } catch {}
        fs.symlinkSync(binCand, dest);
      }
      installed.set(name, 'npm-latest');
      console.log(`Setting up ${name} (npm-latest) ...`);
    } else {
      console.error(`E: Unable to locate package ${name}. Try 'pkg list-all' to browse packages.`);
      process.exitCode = 1;
    }
  }
  writeInstalled(installed);
  process.exit(process.exitCode || 0);
}

if (cmd === 'uninstall' || cmd === 'remove' || cmd === 'rm') {
  const installed = readInstalled();
  for (const name of rest) {
    if (!installed.has(name)) {
      console.log(`Package '${name}' is not installed, so not removed.`);
      continue;
    }
    const target = path.join(BIN_DIR, name);
    try { fs.unlinkSync(target); } catch {}
    installed.delete(name);
    console.log(`Removing ${name} ...`);
  }
  writeInstalled(installed);
  process.exit(0);
}

if (cmd === 'autoclean' || cmd === 'clean') {
  console.log('Del cached archives ... Done.');
  process.exit(0);
}

console.error(`Unknown pkg command '${cmd}'. Run 'pkg help' for usage.`);
process.exit(1);
