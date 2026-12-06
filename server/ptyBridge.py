import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios
import time


def set_winsize(fd: int, rows: int, cols: int) -> None:
    try:
        winsize = struct.pack("HHHH", max(1, rows), max(1, cols), 0, 0)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)
    except OSError:
        pass


def read_proc_info(pid: int) -> tuple[str, str]:
    comm = ""
    cmdline = ""
    try:
        with open(f"/proc/{pid}/comm", "r", encoding="utf-8", errors="ignore") as f:
            comm = f.read().strip()
    except OSError:
        pass
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            raw = f.read()
            if raw:
                cmdline = raw.replace(b"\x00", b" ").decode("utf-8", errors="ignore").strip()
    except OSError:
        pass
    return comm, cmdline


def get_child_pids(pid: int) -> list[int]:
    try:
        with open(f"/proc/{pid}/task/{pid}/children", "r", encoding="utf-8") as f:
            return [int(x) for x in f.read().split() if x.isdigit()]
    except OSError:
        return []


def get_cwd(pid: int) -> str:
    try:
        return os.readlink(f"/proc/{pid}/cwd")
    except OSError:
        return ""


def emit_status(fd: int, payload: dict) -> None:
    try:
        line = (json.dumps(payload) + "\n").encode("utf-8")
        os.write(fd, line)
    except OSError:
        pass


def main() -> None:
    cols = int(os.environ.get("TERM_COLS", "80"))
    rows = int(os.environ.get("TERM_ROWS", "24"))
    rcfile = os.environ.get("TERMUX_RCFILE", "")
    home_dir = os.environ.get("HOME", os.getcwd())

    master_fd, slave_fd = pty.openpty()
    set_winsize(master_fd, rows, cols)

    pid = os.fork()
    if pid == 0:
        # Child process: become session leader and attach controlling TTY
        os.close(master_fd)
        for cfd in (3, 4):
            try:
                os.close(cfd)
            except OSError:
                pass
        os.setsid()
        fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)

        os.dup2(slave_fd, 0)
        os.dup2(slave_fd, 1)
        os.dup2(slave_fd, 2)
        if slave_fd > 2:
            os.close(slave_fd)

        try:
            os.chdir(home_dir)
        except OSError:
            pass

        shell = "/bin/bash" if os.path.exists("/bin/bash") else "/bin/sh"
        args = [shell, "--noprofile", "--rcfile", rcfile, "-i"] if (shell.endswith("bash") and rcfile and os.path.exists(rcfile)) else [shell, "-i"]
        os.execvp(shell, args)
        os._exit(1)

    # Parent bridge
    os.close(slave_fd)
    fcntl.fcntl(master_fd, fcntl.F_SETFL, os.O_NONBLOCK)
    fcntl.fcntl(0, fcntl.F_SETFL, os.O_NONBLOCK)
    try:
        fcntl.fcntl(3, fcntl.F_SETFL, os.O_NONBLOCK)
    except OSError:
        pass

    stdin_buf = b""
    ctrl_buf = b""
    last_status = None
    last_poll = 0.0
    child_exited = False
    exit_code = 0

    def handle_sigchld(_signum, _frame):
        nonlocal child_exited, exit_code
        try:
            wpid, status = os.waitpid(pid, os.WNOHANG)
            if wpid == pid:
                child_exited = True
                exit_code = os.waitstatus_to_exitcode(status)
        except ChildProcessError:
            child_exited = True

    signal.signal(signal.SIGCHLD, handle_sigchld)

    while not child_exited:
        read_fds = [master_fd, 0, 3]
        try:
            rlist, _, _ = select.select(read_fds, [], [], 0.12)
        except InterruptedError:
            continue
        except (ValueError, OSError):
            break

        if master_fd in rlist:
            try:
                data = os.read(master_fd, 16384)
                if not data:
                    break
                os.write(1, data)
            except OSError as e:
                if e.errno not in (errno.EAGAIN, errno.EIO):
                    break
                if e.errno == errno.EIO:
                    break

        if 0 in rlist:
            try:
                chunk = os.read(0, 8192)
                if not chunk:
                    # stdin closed
                    try:
                        os.killpg(pid, signal.SIGHUP)
                    except OSError:
                        pass
                    break
                stdin_buf += chunk
                while stdin_buf:
                    written = os.write(master_fd, stdin_buf)
                    stdin_buf = stdin_buf[written:]
            except OSError as e:
                if e.errno != errno.EAGAIN:
                    break

        if 3 in rlist:
            try:
                c_chunk = os.read(3, 4096)
                if c_chunk:
                    ctrl_buf += c_chunk
                    while b"\n" in ctrl_buf:
                        line, ctrl_buf = ctrl_buf.split(b"\n", 1)
                        try:
                            msg = json.loads(line.decode("utf-8"))
                            if msg.get("type") == "resize":
                                set_winsize(master_fd, int(msg.get("rows", 24)), int(msg.get("cols", 80)))
                            elif msg.get("type") == "signal":
                                sig_name = msg.get("signal", "SIGINT")
                                sig = getattr(signal, sig_name, signal.SIGINT)
                                try:
                                    fg = os.tcgetpgrp(master_fd)
                                    os.killpg(fg, sig)
                                except OSError:
                                    pass
                        except Exception:
                            pass
            except OSError:
                pass

        now = time.monotonic()
        if now - last_poll >= 0.18:
            last_poll = now
            try:
                fg_pgrp = os.tcgetpgrp(master_fd)
            except OSError:
                fg_pgrp = pid

            children = get_child_pids(pid)
            active = (fg_pgrp != pid and fg_pgrp > 0) or len(children) > 0
            target_pid = fg_pgrp if (fg_pgrp != pid and fg_pgrp > 0) else (children[0] if children else pid)
            comm, cmdline = read_proc_info(target_pid)
            cwd = get_cwd(pid)

            status = {
                "active": active,
                "fgPid": target_pid,
                "comm": comm,
                "cmdline": cmdline,
                "cwd": cwd,
                "childCount": len(children),
            }
            if status != last_status:
                last_status = status
                emit_status(4, status)

    try:
        os.close(master_fd)
    except OSError:
        pass
    emit_status(4, {"exited": True, "code": exit_code})


if __name__ == "__main__":
    main()
