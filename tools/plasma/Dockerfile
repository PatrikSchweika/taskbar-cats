# The newest Plasma, without a screen, for tools/test-plasma.sh.
FROM fedora:45

RUN dnf -y install --setopt=install_weak_deps=False \
        kwin kwin-wayland plasma-workspace plasma-desktop \
        systemsettings kf6-kpackage kf6-kconfig kwrite konsole \
        qt6-qtsvg qt6-qtwayland qt6-qtdeclarative-devel \
        mesa-dri-drivers mesa-libgbm mesa-libEGL \
        dbus-daemon dbus-tools python3-dbus python3-pillow \
        plasma-wayland-protocols-devel wayland-devel gcc \
        procps-ng libcap google-noto-sans-fonts breeze-icon-theme \
    && dnf clean all
# A container may not raise its priority, and KWin does not start with a
# capability it cannot have.
RUN setcap -r /usr/bin/kwin_wayland
RUN rpm -q kwin plasma-desktop qt6-qtdeclarative

RUN useradd --create-home --uid 1000 cat \
    && install -d -o cat -m 700 /run/user/1000
ENV XDG_RUNTIME_DIR=/run/user/1000

COPY start.sh shot.py point.c held.c /opt/plasma/
RUN cd /opt/plasma \
    && protocol=/usr/share/plasma-wayland-protocols/fake-input.xml \
    && wayland-scanner client-header $protocol fake-input.h \
    && wayland-scanner private-code $protocol fake-input.c \
    && gcc -Wall -o point point.c fake-input.c -lwayland-client -lm \
    && gcc -Wall -o held held.c -lwayland-client

USER cat
WORKDIR /home/cat
CMD ["bash", "/opt/plasma/start.sh"]
