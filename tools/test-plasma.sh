#!/bin/bash
# Run taskbar-cats in a throwaway KDE Plasma that cannot touch your desktop.
#
# KWin and Plasma's panel run without a screen, in a Docker container with no
# network and a memory limit. Needs Docker and a graphics device.
#
# PLASMA_IMAGE says which Plasma: fedora, the newest and what you get without it,
# or kubuntu, the one in the current Kubuntu LTS. Give it to every command. Both
# can run at once, and stop removes both.
#
#   tools/test-plasma.sh start [screens] [scale] [size]  # of each, in logical
#                                              # pixels; 1280x720 if not given
#   npm run kde:build && tools/test-plasma.sh install
#   tools/test-plasma.sh run -d konsole        # -d: leave it running
#   tools/test-plasma.sh run qdbus-qt6 org.kde.KWin /KWin supportInformation
#   tools/test-plasma.sh point 640,690,2 click # x,y,seconds to get there
#   tools/test-plasma.sh point 900,400,1 wheel,5   # scroll down five notches
#   tools/test-plasma.sh point 900,400,1 wheel,1,15         # a notch in 15 events
#   tools/test-plasma.sh point 900,400,1 swipe,900,200,0.5  # with a finger, from there
#   tools/test-plasma.sh key 29,56,46          # held together: Ctrl+Alt+C
#   tools/test-plasma.sh key 29,56,46:2        # for two seconds
#   tools/test-plasma.sh key 1                 # Escape
#   tools/test-plasma.sh type "Miso 2"         # what a US keyboard has
#   tools/test-plasma.sh shortcut "Taskbar Cats: settings"   # one of KWin's, by name
#   tools/test-plasma.sh colours BreezeDark    # or BreezeLight
#   tools/test-plasma.sh shot out.png [x,y,w,h] [zoom]
#   tools/test-plasma.sh held 5                # for how long KWin keeps programs waiting
#   tools/test-plasma.sh put <file>            # into its Downloads folder
#   tools/test-plasma.sh restart               # as after a crash; the home folder stays
#   tools/test-plasma.sh log                   # KWin's, with what the script logs
#   tools/test-plasma.sh stop
#
# Always stop it when you are done, also after a failure.
set -u
SCRIPT=taskbar-cats
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

die() { echo "$*" >&2; exit 1; }

# The image and the container have the same name.
FEDORA=taskbar-cats-plasma
KUBUNTU=taskbar-cats-plasma-kubuntu
case "${PLASMA_IMAGE:-fedora}" in
    fedora)  NAME=$FEDORA DOCKERFILE=Dockerfile ;;
    kubuntu) NAME=$KUBUNTU DOCKERFILE=Dockerfile.kubuntu ;;
    *)       die "PLASMA_IMAGE is fedora or kubuntu, not $PLASMA_IMAGE" ;;
esac

# Fails unless the container is gone afterwards: it may hold 4 GB of memory.
# In a session of their own, as docker heeds a Ctrl+C even if told to ignore it.
remove() {
    local name="$1" error left
    error="$(setsid --wait docker rm --force "$name" 2>&1 >/dev/null)"
    left="$(setsid --wait docker ps --all --quiet --filter "name=^/$name\$" 2>&1)" && [ -z "$left" ] && return
    echo "could not stop $name: ${error:-$left}" >&2
    return 1
}

# Both, whatever PLASMA_IMAGE says, so that none is ever forgotten.
stop() {
    local failed=0
    remove "$FEDORA" || failed=1
    remove "$KUBUNTU" || failed=1
    [ "$failed" = 0 ] && echo "stopped"
}

# The device to draw with. NVIDIA's needs its own driver inside the container.
gpu() {
    if [ -n "${PLASMA_GPU:-}" ]; then echo "$PLASMA_GPU"; return; fi
    local device
    for device in /dev/dri/renderD*; do
        [ -e "$device" ] || continue
        [ "$(cat "/sys/class/drm/${device##*/}/device/vendor" 2>/dev/null)" = 0x10de ] && continue
        echo "$device"
        return
    done
}

# A command inside the session. Options for docker exec come before a --.
inside() {
    local options=()
    while [ "$1" != -- ]; do options+=("$1"); shift; done
    shift
    docker exec "${options[@]}" "$NAME" bash -c '. ~/session.env && exec "$@"' _ "$@"
}

start() {
    local screens="${1:-1}" scale="${2:-1}" size="${3:-1280x720}" device
    [[ "$size" =~ ^[0-9]+x[0-9]+$ ]] || die "a size is like 1280x600, not $size"
    device="$(gpu)"
    [ -n "$device" ] || die "no graphics device that works here; name one in PLASMA_GPU"
    remove "$NAME" || exit 1
    # However this ends before Plasma is up, the container must not stay, also
    # when somebody presses Ctrl+C again while it is being removed.
    trap 'trap "" HUP INT TERM; remove "$NAME"' EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
    docker build --quiet --tag "$NAME" --file "$ROOT/tools/plasma/$DOCKERFILE" "$ROOT/tools/plasma" >/dev/null \
        || die "could not build the image"
    docker run --detach --name "$NAME" \
        --network none --memory 4g --memory-swap 4g --pids-limit 1500 \
        --device "$device" --group-add "$(stat -c %g "$device")" \
        --env LANG=C.UTF-8 --env SCREENS="$screens" --env SCALE="$scale" --env SIZE="$size" \
        "$NAME" >/dev/null || die "could not start the container"
    wait_for_panel "$screens" "$scale" "$size"
    trap - EXIT HUP INT TERM
}

# Kills the whole session at once and starts another in the same container. So
# everything in the home folder is still there, and it is never this machine's.
# An installed script loads with the new session, without another install.
restart() {
    local size
    size="$(inside -- bash -c 'echo "$SCREENS $SCALE $SIZE"')" || die "nothing to restart: start it first"
    docker kill "$NAME" >/dev/null && docker start "$NAME" >/dev/null \
        || die "could not restart the container"
    # shellcheck disable=SC2086 # Three words on purpose.
    wait_for_panel $size
}

wait_for_panel() {
    local screens="$1" scale="$2" size="$3"
    for _ in $(seq 30); do
        sleep 1
        has_panel || continue
        [ "$scale" = 1 ] || rescale "$screens" "$scale" "${size%x*}" || die "could not scale the screens"
        echo "Plasma is up"
        return
    done
    docker exec "$NAME" bash -c 'tail -n 20 ~/kwin.log ~/plasma.log' >&2 \
        || docker logs --tail 20 "$NAME" >&2
    die "Plasma did not come up"
}

has_panel() {
    local panels
    panels="$(inside -- timeout 5 qdbus-qt6 org.kde.plasmashell /PlasmaShell \
        org.kde.PlasmaShell.evaluateScript 'print(panels().length)' 2>/dev/null)"
    [ "${panels:-0}" -gt 0 ] 2>/dev/null
}

# KWin makes its screens larger by the scale it is started with, but does not
# scale what is on them. After this they have their logical size again.
rescale() {
    local screens="$1" scale="$2" width="$3" changes=() i
    for ((i = 0; i < screens; i++)); do
        changes+=("output.Virtual-$i.scale.$scale" "output.Virtual-$i.position.$((i * width)),0")
    done
    inside -- timeout 10 kscreen-doctor "${changes[@]}" >/dev/null || return 1
    # It says nothing of a change that was refused, so ask KWin. KWin rounds.
    for _ in $(seq 10); do
        sleep 1
        inside -- timeout 5 qdbus-qt6 org.kde.KWin /KWin supportInformation \
            | awk -v screens="$screens" -v scale="$scale" '
                /^Scale: / && ($2 - scale) ^ 2 < 0.0001 { right++ }
                END { exit right != screens }' && return
    done
    return 1
}

kwin_scripting() {
    inside -- qdbus-qt6 org.kde.KWin /Scripting "org.kde.kwin.Scripting.$1" "${@:2}"
}

# build-kde/ as it is now. Once per start: until it ends, KWin keeps the code it
# has loaded, whatever is installed over it. It looks for new scripts when it is
# told that its settings changed, in a list that it keeps for half a minute.
install() {
    [ -f "$ROOT/build-kde/metadata.json" ] || die "nothing built: npm run kde:build"
    inside -- kpackagetool6 -t KWin/Script -s "$SCRIPT" >/dev/null 2>&1 \
        && die "KWin would keep the code it has: start again, then install"
    docker cp --quiet "$ROOT/build-kde" "$NAME:/tmp/package" || exit 1
    inside -- kpackagetool6 -t KWin/Script -i /tmp/package || exit 1
    inside -- kwriteconfig6 --file kwinrc --group Plugins --key "${SCRIPT}Enabled" true
    for _ in $(seq 12); do
        inside -- qdbus-qt6 org.kde.KWin /KWin reconfigure
        sleep 3
        [ "$(kwin_scripting isScriptLoaded "$SCRIPT")" = true ] && { echo "installed"; return; }
    done
    die "KWin did not load the script; see $0 log"
}

# The file somebody has just downloaded.
put() {
    [ $# = 1 ] || usage
    inside -- mkdir -p Downloads && docker cp --quiet "$1" "$NAME:/home/cat/Downloads/"
}

run() {
    local options=()
    [ "${1:-}" = -d ] && { options=(-d); shift; }
    [ $# -gt 0 ] || usage
    inside "${options[@]}" -- "$@"
}

# As if its keys were pressed, also when it has none.
shortcut() {
    [ $# = 1 ] || usage
    inside -- qdbus-qt6 org.kde.kglobalaccel /component/kwin \
        org.kde.kglobalaccel.Component.invokeShortcut "$1"
}

shot() {
    local out="${1:-}"
    [ -n "$out" ] || usage
    inside -- python3 /opt/plasma/shot.py /tmp/shot.png "${@:2}" || exit 1
    docker cp --quiet "$NAME:/tmp/shot.png" "$out" && echo "$out"
}

usage() {
    echo "usage: $0 start [screens] [scale] [size] | restart | stop | install | put <file> |" >&2
    echo "       point <x,y,secs|down|up|click|right|wheel,notches[,events]|swipe,x,y,secs>... |" >&2
    echo "       key <code[,code][:secs]>... | type <text> | shortcut <name> | colours <scheme> |" >&2
    echo "       shot <file> [x,y,w,h] [zoom] | held <secs> | log | run [-d] <command>..." >&2
    exit 1
}

command="${1:-}"
[ $# -gt 0 ] && shift
case "$command" in
    start)   start "$@" ;;
    restart) restart ;;
    stop)    stop ;;
    install) install ;;
    put)     put "$@" ;;
    point)   inside -- /opt/plasma/point "$@" ;;
    held)    inside -- /opt/plasma/held "$@" ;;
    key)     inside -- /opt/plasma/point key "$@" ;;
    type)    [ $# = 1 ] || usage; inside -- /opt/plasma/point type "$1" ;;
    shortcut) shortcut "$@" ;;
    colours) [ $# = 1 ] || usage; inside -- plasma-apply-colorscheme "$1" ;;
    shot)    shot "$@" ;;
    log)     docker exec "$NAME" bash -c 'cat ~/kwin.log' ;;
    run)     run "$@" ;;
    *)       usage ;;
esac
