/*
 * A hand on the mouse and the keyboard, through KWin's fake-input protocol.
 *
 *     point <x,y,seconds | down | up | click | right>...
 *     point key <code[,code...]>...
 *
 * Positions are logical pixels across all screens. To drag, give the down, the
 * way and the up in one run. Key codes are those of linux/input-event-codes.h;
 * codes joined by commas are held together.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include <linux/input-event-codes.h>
#include <wayland-client.h>

#include "fake-input.h"

/* Where the last run left the pointer, as the protocol does not say. */
#define PLACE "/tmp/pointer"
#define PRESS_US 60000
#define STEPS_PER_SECOND 30
#define MAX_KEYS 8

static struct wl_display *display;
static struct org_kde_kwin_fake_input *input;

static void found(void *data, struct wl_registry *registry, uint32_t name,
                  const char *interface, uint32_t version)
{
    if (strcmp(interface, org_kde_kwin_fake_input_interface.name) == 0)
        input = wl_registry_bind(registry, name, &org_kde_kwin_fake_input_interface,
                                 version < 4 ? version : 4);
}

static void lost(void *data, struct wl_registry *registry, uint32_t name) {}

static const struct wl_registry_listener listener = {found, lost};

static void wait_us(int us)
{
    wl_display_roundtrip(display);
    usleep(us);
}

static void press(uint32_t button)
{
    org_kde_kwin_fake_input_button(input, button, 1);
    wait_us(PRESS_US);
    org_kde_kwin_fake_input_button(input, button, 0);
}

static void move(double x, double y)
{
    org_kde_kwin_fake_input_pointer_motion_absolute(input, wl_fixed_from_double(x),
                                                    wl_fixed_from_double(y));
}

/* Glide there. Where it already is, it trembles like a hand does. */
static void glide(double *x, double *y, double to_x, double to_y, double seconds)
{
    int steps = seconds * STEPS_PER_SECOND;
    int still = to_x == *x && to_y == *y;

    for (int i = 1; i <= steps; i++) {
        double part = (double)i / steps;
        double tremble = still && i % 2 ? 3 : 0;
        move(*x + (to_x - *x) * part + tremble, *y + (to_y - *y) * part);
        wait_us(1000000 / STEPS_PER_SECOND);
    }
    move(to_x, to_y);
    *x = to_x;
    *y = to_y;
}

static void type(char *chord)
{
    int keys[MAX_KEYS], count = 0;

    for (char *key = strtok(chord, ","); key && count < MAX_KEYS; key = strtok(NULL, ","))
        keys[count++] = atoi(key);
    for (int i = 0; i < count; i++)
        org_kde_kwin_fake_input_keyboard_key(input, keys[i], 1);
    wait_us(PRESS_US);
    while (count--)
        org_kde_kwin_fake_input_keyboard_key(input, keys[count], 0);
}

int main(int argc, char **argv)
{
    double x = 0, y = 0, to_x, to_y, seconds;
    int typing = argc > 1 && strcmp(argv[1], "key") == 0;
    FILE *place;

    display = wl_display_connect(NULL);
    if (!display) {
        fputs("point: no Wayland display\n", stderr);
        return 1;
    }
    wl_registry_add_listener(wl_display_get_registry(display), &listener, NULL);
    wl_display_roundtrip(display);
    if (!input) {
        fputs("point: KWin does not offer fake input\n", stderr);
        return 1;
    }
    org_kde_kwin_fake_input_authenticate(input, "taskbar-cats", "testing");

    if ((place = fopen(PLACE, "r"))) {
        if (fscanf(place, "%lf %lf", &x, &y) != 2)
            x = y = 0;
        fclose(place);
    }
    /* To KWin every run is a new mouse, whose clicks go nowhere until it moves. */
    if (!typing) {
        move(x, y);
        wait_us(PRESS_US);
    }
    for (int i = typing ? 2 : 1; i < argc; i++) {
        char *step = argv[i];
        if (typing)
            type(step);
        else if (strcmp(step, "down") == 0)
            org_kde_kwin_fake_input_button(input, BTN_LEFT, 1);
        else if (strcmp(step, "up") == 0)
            org_kde_kwin_fake_input_button(input, BTN_LEFT, 0);
        else if (strcmp(step, "click") == 0)
            press(BTN_LEFT);
        else if (strcmp(step, "right") == 0)
            press(BTN_RIGHT);
        else if (sscanf(step, "%lf,%lf,%lf", &to_x, &to_y, &seconds) == 3)
            glide(&x, &y, to_x, to_y, seconds);
        else {
            fprintf(stderr, "point: cannot read %s\n", step);
            return 1;
        }
        wait_us(PRESS_US);
    }
    if ((place = fopen(PLACE, "w"))) {
        fprintf(place, "%f %f\n", x, y);
        fclose(place);
    }
    return 0;
}
