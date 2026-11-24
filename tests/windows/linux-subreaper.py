"""Run the shared launcher tests when the Linux container PID 1 cannot reap."""

import ctypes
import os
import sys


def main():
    if sys.platform != "linux" or len(sys.argv) < 2:
        raise SystemExit("Usage on Linux: python3 linux-subreaper.py COMMAND [ARG ...]")

    libc = ctypes.CDLL(None, use_errno=True)
    set_child_subreaper = 36
    if libc.prctl(set_child_subreaper, 1, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), "PR_SET_CHILD_SUBREAPER")

    command_pid = os.fork()
    if command_pid == 0:
        os.execvp(sys.argv[1], sys.argv[1:])

    while True:
        pid, status = os.wait()
        if pid == command_pid:
            return os.waitstatus_to_exitcode(status)


if __name__ == "__main__":
    raise SystemExit(main())
