#!/bin/bash
# Run taskbar-cats in a throwaway GNOME Shell that cannot touch your desktop.
#
# Uses `gnome-shell --headless --virtual-monitor`, its own D-Bus session, and
# its own dconf store (via XDG_CONFIG_HOME), so nothing here changes your live
# session's settings or extensions. XDG_DATA_HOME is left alone so the shell
# still finds the extension you installed with `make install`.
#
#   tools/test-shell.sh start [/dconf/key=value ...]
#   tools/test-shell.sh shot 3 out      # 3s screencast -> out000.png, out001.png…
#   tools/test-shell.sh point 800,850,2 click 800,850,10   # x,y,seconds to get there
#   tools/test-shell.sh log
#   tools/test-shell.sh stop
#
# Always stop it when you are done, and don't launch `gnome-shell --headless`
# any other way: see the note above stop().
#
# Screenshots go through Screencast because the Screenshot D-Bus API refuses
# external callers.
set -u
DIR="${TMPDIR:-/tmp}/taskbar-cats-test"
mkdir -p "$DIR"
LOG="$DIR/shell.log"
BUS="$DIR/bus.env"
# One scope per $DIR, so parallel checkouts with their own TMPDIR don't collide.
UNIT="taskbar-cats-test-$(printf %s "$DIR" | sha256sum | cut -c1-12).scope"
MEMORY_MAX=4G

# The shell runs in its own systemd scope, and stop() ends everything in it.
# Killing the process group is not enough: gnome-shell starts ibus-daemon in a
# group of its own, and once its D-Bus session is gone an orphaned ibus-daemon
# spins and leaks about 4 GB a minute until the machine locks up. The scope's
# memory limit is the backstop for a shell that is never stopped.

# Talk to the real user manager even if the caller points XDG_RUNTIME_DIR or the
# session bus at a sandbox.
user_systemd() {
    local runtime="/run/user/$(id -u)"
    XDG_RUNTIME_DIR="$runtime" DBUS_SESSION_BUS_ADDRESS="unix:path=$runtime/bus" "$@"
}

stop() {
    if user_systemd systemctl --user --quiet is-active "$UNIT"; then
        user_systemd systemctl --user stop "$UNIT" || {
            echo "could not stop $UNIT" >&2; return 1; }
    fi
    echo "stopped"
}

start() {
    stop >/dev/null || exit 1
    rm -f "$LOG" "$BUS"
    export XDG_CONFIG_HOME="$DIR/config"
    export XDG_CACHE_HOME="$DIR/cache"
    # The cache goes too: started with the one of an earlier run, ibus-daemon spins
    # and leaks even while its shell is alive.
    rm -rf "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
    mkdir -p "$XDG_CONFIG_HOME"
    local runtime="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    user_systemd setsid systemd-run --user --scope --quiet --collect --unit="$UNIT" \
        -p MemoryMax="$MEMORY_MAX" -p MemorySwapMax=0 -p OOMPolicy=kill \
        -p TimeoutStopSec=5 \
        env XDG_RUNTIME_DIR="$runtime" dbus-run-session -- bash -c '
        dconf write /org/gnome/shell/disable-user-extensions false
        dconf write /org/gnome/shell/enabled-extensions \
            "[\"ubuntu-dock@ubuntu.com\",\"taskbar-cats@patrikschweika.github.io\"]"
        dconf write /org/gnome/shell/extensions/dash-to-dock/dock-position "\"BOTTOM\""
        dconf write /org/gnome/shell/extensions/dash-to-dock/dock-fixed true
        dconf write /org/gnome/shell/extensions/dash-to-dock/dash-max-icon-size 48
        dconf write /org/gnome/shell/favorite-apps \
            "[\"firefox_firefox.desktop\",\"org.gnome.Nautilus.desktop\",\"org.gnome.Terminal.desktop\",\"org.gnome.Calculator.desktop\"]"
        for kv in "$@"; do dconf write "${kv%%=*}" "${kv#*=}"; done
        echo "BUS=$DBUS_SESSION_BUS_ADDRESS" > "'"$BUS"'"
        exec gnome-shell --headless --virtual-monitor 1600x900 --wayland
    ' _ "$@" > "$LOG" 2>&1 &
    for _ in $(seq 1 40); do
        grep -q "GNOME Shell started" "$LOG" 2>/dev/null && break
        sleep 1
    done
    grep -q "GNOME Shell started" "$LOG" && echo "shell up ($DIR)" || {
        echo "shell FAILED to start; see $LOG"; stop >/dev/null; exit 1; }
}

# Talk to the shell over one connection for as long as it takes. The shell ends a
# screencast, or a remote pointer, once whoever asked for it has disconnected, so
# a `gdbus call` would end it at once.
drive() {
    BUS_FILE="$BUS" /usr/bin/python3 - "$@" <<'PY'
import os, sys, time
from gi.repository import Gio, GLib

address = open(os.environ["BUS_FILE"]).read().strip().removeprefix("BUS=")
flags = Gio.DBusConnectionFlags
bus = Gio.DBusConnection.new_for_address_sync(
    address, flags.AUTHENTICATION_CLIENT | flags.MESSAGE_BUS_CONNECTION, None, None)


def call(name, path, interface, method, args=None):
    return bus.call_sync(name, path, interface, method, args, None, 0, 10000, None)


def cast(seconds, file):
    target = ("org.gnome.Shell.Screencast", "/org/gnome/Shell/Screencast",
              "org.gnome.Shell.Screencast")
    options = {"draw-cursor": GLib.Variant("b", True),
               "framerate": GLib.Variant("i", 10)}
    # While it records, GNOME lists the encoder as one that crashed, in the runtime
    # directory we share with the desktop. If this shell dies before it takes that
    # back, your own screen recorder would skip the encoder too.
    crashed = os.path.join(GLib.get_user_runtime_dir(),
                           "gnome-shell-screencast-pipeline-blocklist")
    before = open(crashed).read() if os.path.exists(crashed) else None
    try:
        call(*target, "Screencast", GLib.Variant("(sa{sv})", (file, options)))
        time.sleep(float(seconds))
        call(*target, "StopScreencast")
    finally:
        if before is not None:
            open(crashed, "w").write(before)
        elif os.path.exists(crashed):
            os.remove(crashed)


def point(*steps):
    """Glide from the top left corner through each "x,y,seconds" or "click"."""
    name = "org.gnome.Mutter.RemoteDesktop"
    path = call(name, "/org/gnome/Mutter/RemoteDesktop", name, "CreateSession").unpack()[0]

    def session(method, args=None):
        call(name, path, name + ".Session", method, args)

    def move(dx, dy):
        session("NotifyPointerMotionRelative", GLib.Variant("(dd)", (dx, dy)))

    session("Start")
    move(-9999, -9999)
    x = y = 0.0
    for step in steps:
        if step == "click":
            for down in (True, False):
                session("NotifyPointerButton", GLib.Variant("(ib)", (272, down)))
                time.sleep(0.1)
            continue
        to_x, to_y, seconds = map(float, step.split(","))
        ticks = max(1, round(seconds * 30))
        for i in range(ticks):
            # Where it already is, it trembles like a hand does.
            still = (to_x, to_y) == (x, y)
            tremble = (3 if i % 2 else -3) if still and ticks > 1 else 0
            move((to_x - x) / ticks + tremble, (to_y - y) / ticks)
            time.sleep(1 / 30)
        x, y = to_x, to_y
    session("Stop")


{"cast": cast, "point": point}[sys.argv[1]](*sys.argv[2:])
PY
}

shot() {
    local secs="${1:-3}" out="${2:-frame}"
    rm -f "$DIR/cast.webm" "$DIR/$out"*.png
    drive cast "$secs" "$DIR/cast.webm"
    sleep 1
    gst-launch-1.0 -q filesrc location="$DIR/cast.webm" ! decodebin ! videoconvert \
        ! pngenc snapshot=false ! multifilesink location="$DIR/$out%03d.png" 2>/dev/null
    ls "$DIR/$out"*.png 2>/dev/null
}

case "${1:-}" in
    start)   shift; start "$@" ;;
    stop)    stop ;;
    restart) stop; shift; start "$@" ;;
    shot)    shift; shot "$@" ;;
    point)   shift; drive point "$@" ;;
    log)     tail -f "$LOG" ;;
    *) echo "usage: $0 start|stop|restart|shot <secs> <prefix>|point <x,y,secs|click>...|log"; exit 1 ;;
esac
