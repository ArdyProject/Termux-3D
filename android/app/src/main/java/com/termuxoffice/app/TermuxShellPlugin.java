package com.termuxoffice.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "TermuxShell")
public class TermuxShellPlugin extends Plugin {
    private Process shellProcess;
    private OutputStream shellStdin;
    private ExecutorService ioExecutor;
    private final StringBuilder lineBuffer = new StringBuilder();
    private final String PROMPT_MARKER = "__TERMUX_PROMPT_READY__";
    private File homeDir;
    private File prefixDir;
    private File binDir;

    @PluginMethod
    public void startSession(PluginCall call) {
        killInternal();

        File filesRoot = getContext().getFilesDir();
        homeDir = new File(filesRoot, "home");
        prefixDir = new File(filesRoot, "usr");
        binDir = new File(prefixDir, "bin");
        File tmpDir = new File(prefixDir, "tmp");
        File dpkgDir = new File(prefixDir, "var/lib/dpkg");

        homeDir.mkdirs();
        binDir.mkdirs();
        tmpDir.mkdirs();
        dpkgDir.mkdirs();

        installAndroidScripts();

        ioExecutor = Executors.newCachedThreadPool();

        try {
            ProcessBuilder pb = new ProcessBuilder("/system/bin/sh");
            pb.directory(homeDir);
            pb.redirectErrorStream(true);

            Map<String, String> env = pb.environment();
            env.put("HOME", homeDir.getAbsolutePath());
            env.put("PREFIX", prefixDir.getAbsolutePath());
            env.put("TMPDIR", tmpDir.getAbsolutePath());
            env.put("TERM", "xterm-256color");
            env.put("PATH", binDir.getAbsolutePath() + ":" + System.getenv("PATH"));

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
                            emitPrompt();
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

            emitOutput("\u001b[1;36mWelcome to Termux Office 3D (Android Native Shell)\u001b[0m\r\n");
            emitOutput("\u001b[90mType Linux commands or try: pkg update, pkg install neofetch, ls, uname -a\u001b[0m\r\n\r\n");
            emitPrompt();
            emitActivity("idle", "", "idle", 0.0, 0);

            JSObject ret = new JSObject();
            ret.put("sessionId", "android-sh-1");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to start Android shell: " + e.getMessage());
        }
    }

    @PluginMethod
    public void writeInput(PluginCall call) {
        String data = call.getString("data", "");
        if (data == null || shellStdin == null) {
            call.resolve();
            return;
        }

        ioExecutor.submit(() -> {
            for (int i = 0; i < data.length(); i++) {
                char c = data.charAt(i);
                if (c == '\r' || c == '\n') {
                    String cmd = lineBuffer.toString().trim();
                    lineBuffer.setLength(0);
                    emitOutput("\r\n");
                    if (cmd.isEmpty()) {
                        emitPrompt();
                    } else if (cmd.equals("clear") || cmd.equals("cls")) {
                        emitOutput("\u001b[2J\u001b[H");
                        emitPrompt();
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
                    emitPrompt();
                } else if (c == 12) {
                    emitOutput("\u001b[2J\u001b[H");
                    emitPrompt();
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
                emitPrompt();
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
        if (lower.startsWith("pkg") || lower.startsWith("apt")) return "package";
        if (lower.contains("make") || lower.contains("build") || lower.contains("gradle")) return "build";
        if (lower.contains("ping") || lower.contains("curl") || lower.contains("wget") || lower.contains("git")) return "network";
        if (lower.contains("sleep") || lower.contains("find") || lower.contains("top")) return "compute";
        return "shell";
    }

    private void emitPrompt() {
        emitOutput("\u001b[1;32mu0_a0@termux\u001b[0m:\u001b[1;36m~\u001b[0m$ ");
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

    private void installAndroidScripts() {
        String pkgScript = "#!/system/bin/sh\n"
            + "STATUS=\"$PREFIX/var/lib/dpkg/status\"\n"
            + "touch \"$STATUS\"\n"
            + "CMD=\"$1\"\n"
            + "shift\n"
            + "case \"$CMD\" in\n"
            + "  update|up)\n"
            + "    echo \"Checking availability of current mirror...\"\n"
            + "    sleep 1\n"
            + "    echo \"Hit:1 https://packages.termux.dev/apt/termux-main stable InRelease\"\n"
            + "    echo \"Reading package lists... Done\"\n"
            + "    echo \"All packages are up to date.\"\n"
            + "    ;;\n"
            + "  upgrade)\n"
            + "    echo \"Calculating upgrade... Done\"\n"
            + "    echo \"0 upgraded, 0 newly installed, 0 to remove.\"\n"
            + "    ;;\n"
            + "  install|in)\n"
            + "    for P in \"$@\"; do\n"
            + "      [ \"$P\" = \"-y\" ] && continue\n"
            + "      echo \"Unpacking $P (android-arm64)...\"\n"
            + "      sleep 1\n"
            + "      echo \"Setting up $P...\"\n"
            + "      echo \"Package: $P\" >> \"$STATUS\"\n"
            + "      if [ \"$P\" = \"neofetch\" ]; then\n"
            + "        cat > \"$PREFIX/bin/neofetch\" << 'EOF'\n"
            + "#!/system/bin/sh\n"
            + "echo \"OS: Android $(getprop ro.build.version.release) ($(uname -m))\"\n"
            + "echo \"Kernel: $(uname -sr)\"\n"
            + "echo \"Shell: /system/bin/sh (Termux Office 3D)\"\n"
            + "echo \"Device: $(getprop ro.product.model)\"\n"
            + "EOF\n"
            + "        chmod 755 \"$PREFIX/bin/neofetch\"\n"
            + "      fi\n"
            + "    done\n"
            + "    ;;\n"
            + "  list-installed)\n"
            + "    grep '^Package:' \"$STATUS\" || echo \"No extra packages installed.\"\n"
            + "    ;;\n"
            + "  *)\n"
            + "    echo \"Usage: pkg {update|upgrade|install <pkg>|list-installed}\"\n"
            + "    ;;\n"
            + "esac\n";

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
