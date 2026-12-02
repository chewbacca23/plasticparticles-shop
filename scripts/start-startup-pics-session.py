#!/usr/bin/env python3
"""Start the Desktop startup-pics check in its own session.

LaunchAgents cannot read ~/Desktop. This double-forks the 2-minute loop
from a process that can, and does nothing if that loop is already running.
"""
import os
import subprocess

home = os.path.expanduser("~")
support = os.path.join(home, "Library", "Application Support", "SoulSearchers")
pidfile = os.path.join(support, "startup-pics-session.pid")
script = os.path.join(support, "startup-pics-runner", "scripts", "startup-pics-session.sh")
log = os.path.join(home, "Library", "Logs", "soulsearchers-startup-pics.log")


def already_running():
    try:
        pid = int(open(pidfile).read().strip())
    except (OSError, ValueError):
        return False
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    try:
        command = subprocess.check_output(["ps", "-p", str(pid), "-o", "command="], text=True)
    except subprocess.CalledProcessError:
        return False
    return "startup-pics-session.sh" in command


if already_running():
    raise SystemExit(0)

os.makedirs(support, exist_ok=True)
if os.fork() > 0:
    raise SystemExit(0)
os.setsid()
if os.fork() > 0:
    raise SystemExit(0)

os.chdir("/")
fd = os.open(log, os.O_APPEND | os.O_CREAT | os.O_WRONLY, 0o644)
os.dup2(fd, 1)
os.dup2(fd, 2)
os.execv("/bin/sh", ["/bin/sh", script])
