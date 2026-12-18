#!/bin/bash
# The desktop itself, inside the container: a D-Bus session with KWin, then
# Plasma's panel. Started by tools/test-plasma.sh; never run it on your own
# machine. SCREENS, SCALE and SIZE come from there.
set -u
export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=KDE
export KDE_FULL_SESSION=true KDE_SESSION_VERSION=6

# Nobody is here to type a password, so the screen only locks when told to.
kwriteconfig6 --file kscreenlockerrc --group Daemon --key Autolock false

# A socket left by an earlier run would make KWin take another name.
rm -f "$XDG_RUNTIME_DIR"/wayland-0*

exec dbus-run-session -- bash -c '
    # For every later `docker exec`, which starts outside this session.
    export QT_QPA_PLATFORM=wayland WAYLAND_DISPLAY=wayland-0
    export -p | grep -E " (DBUS_SESSION_BUS_ADDRESS|WAYLAND_DISPLAY|QT_QPA_PLATFORM|XDG_[A-Z_]+|KDE_[A-Z_]+)=" > ~/session.env

    # KWin otherwise refuses screenshots and pretended input from unknown
    # programs, and drops what scripts log.
    env -u QT_QPA_PLATFORM -u WAYLAND_DISPLAY \
        KWIN_SCREENSHOT_NO_PERMISSION_CHECKS=1 KWIN_WAYLAND_NO_PERMISSION_CHECKS=1 \
        QT_FORCE_STDERR_LOGGING=1 \
        QT_LOGGING_RULES="kwin_scripting.debug=true;js.debug=true;qml.debug=true" \
        kwin_wayland --virtual --width "${SIZE%x*}" --height "${SIZE#*x}" \
        --output-count "$SCREENS" --scale "$SCALE" --socket wayland-0 \
        > ~/kwin.log 2>&1 &
    kwin=$!
    for _ in $(seq 50); do
        [ -S "$XDG_RUNTIME_DIR/wayland-0" ] && break
        sleep 0.2
    done
    /usr/libexec/kactivitymanagerd > ~/activities.log 2>&1 &
    plasmashell > ~/plasma.log 2>&1 &
    # Without KWin there is nothing left to test: end, and the container with it.
    wait "$kwin"
'
