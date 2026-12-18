/*
 * How long KWin keeps a program waiting, for this many seconds:
 *
 *     held <seconds>
 *
 * It asks KWin something over and over and times the answers. KWin answers from
 * the thread that runs scripts, draws their windows and everything else, so this
 * is how long it was busy with any of that. The script cannot measure it itself:
 * while something in QML is animated, Qt lets its timers run only once a frame.
 *
 * Prints every wait of over 8 ms and when it was, then how many there were.
 */
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

#include <wayland-client.h>

#define PAUSE_US 500
#define SHOWN_MS 8
#define FRAME_MS 16

static double now_ms(void)
{
    struct timespec time;
    clock_gettime(CLOCK_MONOTONIC, &time);
    return time.tv_sec * 1e3 + time.tv_nsec / 1e6;
}

int main(int argc, char **argv)
{
    double start, end, longest = 0;
    int asked = 0, over = 0;
    struct wl_display *display;

    if (argc != 2 || atof(argv[1]) <= 0) {
        fputs("usage: held <seconds>\n", stderr);
        return 1;
    }
    display = wl_display_connect(NULL);
    if (!display) {
        fputs("held: no Wayland display\n", stderr);
        return 1;
    }
    start = now_ms();
    end = start + atof(argv[1]) * 1e3;
    while (now_ms() < end) {
        double before = now_ms(), waited;
        if (wl_display_roundtrip(display) < 0) {
            fputs("held: KWin is gone\n", stderr);
            return 1;
        }
        waited = now_ms() - before;
        asked++;
        if (waited > longest)
            longest = waited;
        if (waited > FRAME_MS)
            over++;
        if (waited > SHOWN_MS)
            printf("%.0f ms at %.2f s\n", waited, (before - start) / 1e3);
        usleep(PAUSE_US);
    }
    printf("asked %d times: %.1f ms at most, %d times over %d ms\n", asked, longest, over, FRAME_MS);
    return 0;
}
