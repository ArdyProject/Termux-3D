package com.termuxoffice.app;

import android.os.Build;
import android.system.ErrnoException;
import android.system.Os;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "TermuxShell")
public class TermuxShellPlugin extends Plugin {
    private static final String TERMUX_ORIGINAL_PREFIX = "/data/data/com.termux/files/usr";
    private static final String PROMPT_MARKER = "__TERMUX_PROMPT_READY__";

    private Process shellProcess;
    private OutputStream shellStdin;
    private ExecutorService ioExecutor;
    private final StringBuilder lineBuffer = new StringBuilder();
    private final AtomicBoolean installingBootstrap = new AtomicBoolean(false);

    private File homeDir;
    private File prefixDir;
    private File binDir;

    private void ensureDirs() {
        File filesRoot = getContext().getFilesDir();
        homeDir = new File(filesRoot, "home");
        prefixDir = new File(filesRoot, "usr");
        binDir = new File(prefixDir, "bin");
        homeDir.mkdirs();
        binDir.mkdirs();
        new File(prefixDir, "tmp").mkdirs();
        new File(prefixDir, "var/lib/dpkg").mkdirs();
    }

    private String detectTermuxArch() {
        String abi = Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0
            ? Build.SUPPORTED_ABIS[0]
            : "arm64-v8a";
        if (abi.contains("arm64") || abi.contains("aarch64")) return "aarch64";
        if (abi.contains("armeabi")) return "arm";
        if (abi.contains("x86_64")) return "x86_64";
        if (abi.contains("x86")) return "i686";
        return "aarch64";
    }

    private boolean isBootstrapInstalled() {
        ensureDirs();
        File bash = new File(binDir, "bash");
        File dpkg = new File(binDir, "dpkg");
        return bash.exists() && bash.canExecute() && dpkg.exists();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("bootstrapInstalled", isBootstrapInstalled());
        ret.put("arch", detectTermuxArch());
        ret.put("prefix", prefixDir.getAbsolutePath());
        ret.put("home", homeDir.getAbsolutePath());
        call.resolve(ret);
    }

    @PluginMethod
    public void startSession(PluginCall call) {
        startShellInternal(call);
    }

    private void startShellInternal(PluginCall call) {
        killInternal();
        ensureDirs();

        boolean hasBootstrap = isBootstrapInstalled();
        if (!hasBootstrap) {
            installFallbackPkgScript();
        } else {
            writeAptConfig();
        }

        ioExecutor = Executors.newCachedThreadPool();

        try {
            File bashFile = new File(binDir, "bash");
            String shellExe = hasBootstrap ? bashFile.getAbsolutePath() : "/system/bin/sh";

            ProcessBuilder pb = hasBootstrap
                ? new ProcessBuilder(shellExe, "--norc", "--noprofile", "-i")
                : new ProcessBuilder("/system/bin/sh");
            pb.directory(homeDir);
            pb.redirectErrorStream(true);

            Map<String, String> env = pb.environment();
            env.put("HOME", homeDir.getAbsolutePath());
            env.put("PREFIX", prefixDir.getAbsolutePath());
            env.put("TMPDIR", new File(prefixDir, "tmp").getAbsolutePath());
            env.put("TERM", "xterm-256color");
            env.put("COLORTERM", "truecolor");
            env.put("LANG", "en_US.UTF-8");
            env.put("PATH", binDir.getAbsolutePath() + ":" + new File(binDir, "applets").getAbsolutePath() + ":/system/bin:/system/xbin");

            if (hasBootstrap) {
                env.put("LD_LIBRARY_PATH", new File(prefixDir, "lib").getAbsolutePath());
                env.put("APT_CONFIG", new File(prefixDir, "etc/apt/apt.conf").getAbsolutePath());
                env.put("DPKG_ADMINDIR", new File(prefixDir, "var/lib/dpkg").getAbsolutePath());
                env.put("SSL_CERT_FILE", new File(prefixDir, "etc/tls/cert.pem").getAbsolutePath());
                env.put("CURL_CA_BUNDLE", new File(prefixDir, "etc/tls/cert.pem").getAbsolutePath());
            }

            shellProcess = pb.start();
            shellStdin = shellProcess.getOutputStream();
            final InputStream out = shellProcess.getInputStream();

            ioExecutor.submit(() -> {
                byte[] buf = new byte[4096];
                try {
                    int n;
                    while ((n = out.read(buf)) != -1) {
                        String text = new String(buf, 0, n, StandardCharsets.UTF_8);
                        if (text.contains(PROMPT_MARKER)) {
                            text = text.replace(PROMPT_MARKER + "\n", "").replace(PROMPT_MARKER, "");
                            emitActivity("idle", "", "idle", 0.0, 0);
                            if (!text.isEmpty()) {
                                emitOutput(text.replace("\n", "\r\n"));
                            }
                            emitPrompt(hasBootstrap);
                        } else if (!text.isEmpty()) {
                            emitOutput(text.replace("\n", "\r\n"));
                        }
                    }
                } catch (IOException ignored) {
                } finally {
                    int code = 0;
                    try {
                        if (shellProcess != null) code = shellProcess.waitFor();
                    } catch (InterruptedException ignored) {
                    }
                    JSObject exitObj = new JSObject();
                    exitObj.put("code", code);
                    notifyListeners("shellExit", exitObj);
                }
            });

            if (hasBootstrap) {
                emitOutput("\u001b[1;32mTermux Office 3D (Bootstrap " + detectTermuxArch() + " Aktif)\u001b[0m\r\n");
                emitOutput("\u001b[90mShell: " + bashFile.getAbsolutePath() + " · Coba: pkg update && pkg install neofetch\u001b[0m\r\n\r\n");
            } else {
                emitOutput("\u001b[1;36mTermux Office 3D (Android Native /system/bin/sh)\u001b[0m\r\n");
                emitOutput("\u001b[33mTip:\u001b[0m Ketik \u001b[1;32mtermux-setup-bootstrap\u001b[0m atau klik \u001b[1;32mBootstrap Termux\u001b[0m untuk mengunduh biner Termux asli (" + detectTermuxArch() + ").\r\n\r\n");
            }

            emitPrompt(hasBootstrap);
            emitActivity("idle", "", "idle", 0.0, 0);

            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("sessionId", hasBootstrap ? "termux-bash" : "android-sh");
                ret.put("bootstrapInstalled", hasBootstrap);
                call.resolve(ret);
            }
        } catch (Exception e) {
            if (call != null) {
                call.reject("Failed to start Android shell: " + e.getMessage());
            } else {
                emitOutput("\r\n\u001b[31mError starting shell: " + e.getMessage() + "\u001b[0m\r\n");
            }
        }
    }

    @PluginMethod
    public void installBootstrap(PluginCall call) {
        runBootstrapInstall(call);
    }

    private void runBootstrapInstall(PluginCall call) {
        if (!installingBootstrap.compareAndSet(false, true)) {
            if (call != null) call.reject("Bootstrap installation already in progress");
            return;
        }

        ensureDirs();
        final String arch = detectTermuxArch();
        final String downloadUrl = "https://github.com/termux/termux-packages/releases/latest/download/bootstrap-" + arch + ".zip";

        ExecutorService worker = Executors.newSingleThreadExecutor();
        worker.submit(() -> {
            File tmpZip = new File(getContext().getCacheDir(), "bootstrap-" + arch + ".zip");
            File stageDir = new File(getContext().getFilesDir(), "usr.staging");
            try {
                emitActivity("working", "termux-setup-bootstrap", "package", 1.0, 2);
                emitOutput("\r\n\u001b[1;36m[1/4] Mengunduh Termux bootstrap (" + arch + ")...\u001b[0m\r\n");
                emitOutput("\u001b[90mURL: " + downloadUrl + "\u001b[0m\r\n");

                downloadWithRedirects(downloadUrl, tmpZip);

                emitOutput("\r\n\u001b[1;36m[2/4] Mengekstrak arsip ke " + prefixDir.getAbsolutePath() + "...\u001b[0m\r\n");
                deleteRecursive(stageDir);
                stageDir.mkdirs();

                extractZipSafely(tmpZip, stageDir);
                applySymlinks(stageDir);
                patchPrefixReferences(stageDir, prefixDir.getAbsolutePath());
                setExecutablePermissions(stageDir);

                emitOutput("\u001b[1;36m[3/4] Memasang direktori $PREFIX...\u001b[0m\r\n");
                deleteRecursive(prefixDir);
                if (!stageDir.renameTo(prefixDir)) {
                    throw new IOException("Failed to rename staging dir to " + prefixDir.getAbsolutePath());
                }
                new File(prefixDir, "tmp").mkdirs();
                writeAptConfig();

                emitOutput("\u001b[1;32m[4/4] Termux bootstrap selesai dipasang! Memulai ulang shell ke bash...\u001b[0m\r\n\r\n");

                JSObject statusObj = new JSObject();
                statusObj.put("bootstrapInstalled", true);
                statusObj.put("arch", arch);
                notifyListeners("bootstrapComplete", statusObj);

                if (call != null) {
                    call.resolve(statusObj);
                }

                startShellInternal(null);
            } catch (Exception e) {
                emitOutput("\r\n\u001b[31mGagal memasang bootstrap: " + e.getMessage() + "\u001b[0m\r\n");
                emitActivity("idle", "", "idle", 0.0, 0);
                emitPrompt(isBootstrapInstalled());
                if (call != null) {
                    call.reject("Bootstrap install failed: " + e.getMessage());
                }
            } finally {
                tmpZip.delete();
                deleteRecursive(stageDir);
                installingBootstrap.set(false);
                worker.shutdown();
            }
        });
    }

    private void downloadWithRedirects(String urlStr, File destFile) throws IOException {
        String current = urlStr;
        HttpURLConnection conn = null;
        for (int hop = 0; hop < 8; hop++) {
            URL url = new URL(current);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "TermuxOffice3D/1.0");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) throw new IOException("Redirect without Location header");
                current = new URL(url, loc).toString();
                continue;
            }
            if (code >= 400) {
                conn.disconnect();
                throw new IOException("HTTP " + code + " saat mengunduh bootstrap");
            }
            break;
        }
        if (conn == null) throw new IOException("Koneksi gagal");

        long total = conn.getContentLengthLong();
        long downloaded = 0;
        int lastPct = -1;
        byte[] buf = new byte[16384];
        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             OutputStream out = new BufferedOutputStream(new FileOutputStream(destFile))) {
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                downloaded += n;
                if (total > 0) {
                    int pct = (int) ((downloaded * 100) / total);
                    if (pct != lastPct && (pct % 5 == 0 || pct == 100)) {
                        lastPct = pct;
                        int bars = pct / 5;
                        String bar = "=".repeat(bars) + " ".repeat(20 - bars);
                        emitOutput(String.format("\r[%s] %3d%% (%.1f / %.1f MB)", bar, pct, downloaded / 1048576.0, total / 1048576.0));
                    }
                }
            }
        } finally {
            conn.disconnect();
        }
        emitOutput("\r\n");
    }

    private void extractZipSafely(File zipFile, File destDir) throws IOException {
        String canonicalDest = destDir.getCanonicalPath() + File.separator;
        byte[] buf = new byte[16384];
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(destDir, entry.getName());
                String canonicalOut = outFile.getCanonicalPath();
                if (!canonicalOut.startsWith(canonicalDest)) {
                    throw new IOException("Unsafe zip entry: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    outFile.mkdirs();
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null) parent.mkdirs();
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int n;
                        while ((n = zis.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private void applySymlinks(File stageDir) throws IOException {
        File symlinksFile = new File(stageDir, "SYMLINKS.txt");
        if (!symlinksFile.exists()) return;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(new FileInputStream(symlinksFile), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                String[] parts = line.split("←");
                if (parts.length != 2) continue;
                String target = parts[0];
                String linkRel = parts[1];
                if (linkRel.startsWith("./")) linkRel = linkRel.substring(2);
                File linkFile = new File(stageDir, linkRel);
                File parent = linkFile.getParentFile();
                if (parent != null) parent.mkdirs();
                if (linkFile.exists()) linkFile.delete();
                try {
                    Os.symlink(target, linkFile.getAbsolutePath());
                } catch (ErrnoException ignored) {
                }
            }
        }
        symlinksFile.delete();
    }

    private void patchPrefixReferences(File stageDir, String actualPrefix) {
        String[] textTargets = {
            "etc/apt/sources.list",
            "etc/profile",
            "etc/bash.bashrc",
            "bin/pkg",
            "bin/apt-key",
        };
        for (String rel : textTargets) {
            File f = new File(stageDir, rel);
            if (f.exists() && f.isFile()) {
                rewritePrefixInFile(f, actualPrefix);
            }
        }
        File sourcesD = new File(stageDir, "etc/apt/sources.list.d");
        if (sourcesD.isDirectory()) {
            File[] list = sourcesD.listFiles();
            if (list != null) {
                for (File f : list) {
                    if (f.isFile()) rewritePrefixInFile(f, actualPrefix);
                }
            }
        }
    }

    private void rewritePrefixInFile(File file, String actualPrefix) {
        try {
            byte[] data;
            try (FileInputStream fis = new FileInputStream(file)) {
                data = fis.readAllBytes();
            }
            String content = new String(data, StandardCharsets.UTF_8);
            if (content.contains(TERMUX_ORIGINAL_PREFIX)) {
                String updated = content.replace(TERMUX_ORIGINAL_PREFIX, actualPrefix);
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write(updated.getBytes(StandardCharsets.UTF_8));
                }
            }
        } catch (IOException ignored) {
        }
    }

    private void setExecutablePermissions(File stageDir) {
        String[] execDirs = {"bin", "libexec", "lib/apt/methods"};
        for (String rel : execDirs) {
            chmodTree(new File(stageDir, rel), 0755);
        }
        File libDir = new File(stageDir, "lib");
        if (libDir.isDirectory()) {
            File[] libs = libDir.listFiles();
            if (libs != null) {
                for (File f : libs) {
                    if (f.isFile() && f.getName().contains(".so")) {
                        try { Os.chmod(f.getAbsolutePath(), 0755); } catch (ErrnoException ignored) {}
                    }
                }
            }
        }
    }

    private void chmodTree(File dir, int mode) {
        if (!dir.exists()) return;
        File[] children = dir.listFiles();
        if (children == null) return;
        for (File f : children) {
            if (f.isDirectory()) {
                chmodTree(f, mode);
            } else {
                try {
                    Os.chmod(f.getAbsolutePath(), mode);
                } catch (ErrnoException ignored) {
                }
            }
        }
    }

    private void writeAptConfig() {
        File aptEtc = new File(prefixDir, "etc/apt");
        aptEtc.mkdirs();
        File aptConf = new File(aptEtc, "apt.conf");
        String p = prefixDir.getAbsolutePath();
        String cfg = "Dir \"" + p + "\";\n"
            + "Dir::State \"" + p + "/var/lib/apt\";\n"
            + "Dir::State::status \"" + p + "/var/lib/dpkg/status\";\n"
            + "Dir::Cache \"" + p + "/var/cache/apt\";\n"
            + "Dir::Etc \"" + p + "/etc/apt\";\n"
            + "Dir::Bin::methods \"" + p + "/lib/apt/methods\";\n"
            + "Dir::Bin::dpkg \"" + p + "/bin/dpkg\";\n"
            + "Dir::Log \"" + p + "/var/log/apt\";\n";
        try (FileOutputStream fos = new FileOutputStream(aptConf)) {
            fos.write(cfg.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    @PluginMethod
    public void writeInput(PluginCall call) {
        String data = call.getString("data", "");
        if (data == null || shellStdin == null || ioExecutor == null) {
            call.resolve();
            return;
        }

        final boolean hasBootstrap = isBootstrapInstalled();

        ioExecutor.submit(() -> {
            for (int i = 0; i < data.length(); i++) {
                char c = data.charAt(i);
                if (c == '\r' || c == '\n') {
                    String cmd = lineBuffer.toString().trim();
                    lineBuffer.setLength(0);
                    emitOutput("\r\n");
                    if (cmd.isEmpty()) {
                        emitPrompt(hasBootstrap);
                    } else if (cmd.equals("clear") || cmd.equals("cls")) {
                        emitOutput("\u001b[2J\u001b[H");
                        emitPrompt(hasBootstrap);
                    } else if (cmd.equals("termux-setup-bootstrap")) {
                        runBootstrapInstall(null);
                    } else {
                        String category = classify(cmd);
                        emitActivity("working", cmd, category, 0.9, 1);
                        try {
                            String wrapped = cmd + "\necho " + PROMPT_MARKER + "\n";
                            shellStdin.write(wrapped.getBytes(StandardCharsets.UTF_8));
                            shellStdin.flush();
                        } catch (IOException ignored) {
                        }
                    }
                } else if (c == 127 || c == 8) {
                    if (lineBuffer.length() > 0) {
                        lineBuffer.deleteCharAt(lineBuffer.length() - 1);
                        emitOutput("\b \b");
                    }
                } else if (c == 3) {
                    lineBuffer.setLength(0);
                    emitOutput("^C\r\n");
                    emitActivity("idle", "", "idle", 0.0, 0);
                    emitPrompt(hasBootstrap);
                } else if (c == 12) {
                    emitOutput("\u001b[2J\u001b[H");
                    emitPrompt(hasBootstrap);
                } else if (c >= 32) {
                    lineBuffer.append(c);
                    emitOutput(String.valueOf(c));
                }
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void resize(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void sendSignal(PluginCall call) {
        String sig = call.getString("signal", "SIGINT");
        if ("SIGKILL".equals(sig) || "SIGINT".equals(sig)) {
            emitOutput("^C\r\n");
            emitActivity("idle", "", "idle", 0.0, 0);
            if ("SIGKILL".equals(sig)) {
                killInternal();
            } else {
                emitPrompt(isBootstrapInstalled());
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void killSession(PluginCall call) {
        killInternal();
        call.resolve();
    }

    private void killInternal() {
        if (shellProcess != null) {
            shellProcess.destroyForcibly();
            shellProcess = null;
        }
        if (ioExecutor != null) {
            ioExecutor.shutdownNow();
            ioExecutor = null;
        }
    }

    private String classify(String cmd) {
        String lower = cmd.toLowerCase();
        if (lower.startsWith("pkg") || lower.startsWith("apt") || lower.startsWith("dpkg") || lower.startsWith("pip") || lower.startsWith("npm")) return "package";
        if (lower.contains("make") || lower.contains("build") || lower.contains("gradle") || lower.contains("clang") || lower.contains("gcc")) return "build";
        if (lower.contains("ping") || lower.contains("curl") || lower.contains("wget") || lower.contains("git") || lower.contains("ssh")) return "network";
        if (lower.contains("sleep") || lower.contains("find") || lower.contains("top") || lower.contains("python")) return "compute";
        return "shell";
    }

    private void emitPrompt(boolean hasBootstrap) {
        String tag = hasBootstrap ? "termux" : "sh";
        emitOutput("\u001b[1;32mu0_a0@" + tag + "\u001b[0m:\u001b[1;36m~\u001b[0m$ ");
    }

    private void emitOutput(String text) {
        JSObject obj = new JSObject();
        obj.put("data", text);
        notifyListeners("shellOutput", obj);
    }

    private void emitActivity(String state, String command, String category, double intensity, int childCount) {
        JSObject obj = new JSObject();
        obj.put("state", state);
        obj.put("command", command);
        obj.put("category", category);
        obj.put("intensity", intensity);
        obj.put("childCount", childCount);
        notifyListeners("shellActivity", obj);
    }

    private void installFallbackPkgScript() {
        String pkgScript = "#!/system/bin/sh\n"
            + "if [ \"$1\" = \"install\" ] || [ \"$1\" = \"update\" ] || [ \"$1\" = \"upgrade\" ]; then\n"
            + "  echo \"Bootstrap Termux asli belum terpasang. Ketik: termux-setup-bootstrap\"\n"
            + "  echo \"Atau klik tombol 'Bootstrap Termux' di header terminal untuk mengunduh apt/dpkg/bash asli.\"\n"
            + "  exit 1\n"
            + "fi\n"
            + "echo \"Termux fallback shell. Jalankan 'termux-setup-bootstrap' untuk memasang pkg & apt asli.\"\n";

        try {
            File pkgFile = new File(binDir, "pkg");
            try (FileOutputStream fos = new FileOutputStream(pkgFile)) {
                fos.write(pkgScript.getBytes(StandardCharsets.UTF_8));
            }
            pkgFile.setExecutable(true);
        } catch (IOException ignored) {
        }
    }
}
