"""Save what is on the screens: shot.py <file.png> [x,y,w,h] [zoom].

Through KWin's own D-Bus call, which hands the picture over as raw pixels. The
crop is in the picture's pixels, not logical ones.
"""

import os
import sys
import threading

import dbus
from PIL import Image

NAME = "org.kde.KWin.ScreenShot2"
# QImage formats whose bytes are in this order. The rest KWin uses are BGRA.
RGBA = (16, 17, 18)

screenshots = dbus.SessionBus().get_object(NAME, "/org/kde/KWin/ScreenShot2")
read_end, write_end = os.pipe()
chunks = []


def collect():
    while chunk := os.read(read_end, 1 << 20):
        chunks.append(chunk)


# A picture does not fit in the pipe, so somebody has to read while KWin writes.
reader = threading.Thread(target=collect, daemon=True)
reader.start()
options = dbus.Dictionary(
    # On a scaled screen, every pixel there is and not a smaller copy.
    {"include-cursor": True, "native-resolution": True}, signature="sv"
)
try:
    info = screenshots.CaptureWorkspace(
        options, dbus.types.UnixFd(write_end), dbus_interface=NAME
    )
finally:
    os.close(write_end)
# The picture ends when nobody can write any more. After a failure that may never
# be, as D-Bus has a copy of the write end: then the reader ends with the program.
reader.join()

image = Image.frombuffer(
    "RGBA",
    (int(info["width"]), int(info["height"])),
    b"".join(chunks),
    "raw",
    "RGBA" if int(info["format"]) in RGBA else "BGRA",
    int(info["stride"]),
    1,
).convert("RGB")
if len(sys.argv) > 2:
    x, y, w, h = (int(part) for part in sys.argv[2].split(","))
    image = image.crop((x, y, x + w, y + h))
if len(sys.argv) > 3:
    zoom = int(sys.argv[3])
    image = image.resize((image.width * zoom, image.height * zoom), Image.NEAREST)
image.save(sys.argv[1])
