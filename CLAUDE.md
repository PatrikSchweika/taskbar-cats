# Testing in a headless GNOME Shell

- Start headless shells only with `tools/test-shell.sh`. Never run `gnome-shell --headless` or `dbus-run-session gnome-shell` directly or from a script of your own: the `ibus-daemon` it starts outlives the shell and leaks about 4 GB a minute, which has frozen the whole machine.
- To isolate a run, set `TMPDIR` and `XDG_DATA_HOME` for the script. Use the same `TMPDIR` for `start`, `shot` and `stop`.
- Always run `tools/test-shell.sh stop` when you are done, also after a failure. Then check that `pgrep -a ibus-daemon` lists only the desktop's own daemon.
- If the script can't do what you need, extend it rather than working around it.

# Testing on KDE Plasma

- Start headless Plasma only with `tools/test-plasma.sh`, which runs it in a container with no network and a memory limit. Never run `kwin_wayland` or `plasmashell` on this machine yourself.
- `PLASMA_IMAGE=kubuntu` runs the Plasma of the current Kubuntu LTS instead of the newest one. Give it to every command. Both can run at once.
- Always run `tools/test-plasma.sh stop` when you are done, also after a failure. It removes both. Then check that `docker ps -a` lists no name that begins with `taskbar-cats-plasma`.
- KWin keeps the code of the first script it loads. To try a new build, `start` again before `install`.
- If the script can't do what you need, extend it rather than working around it.
