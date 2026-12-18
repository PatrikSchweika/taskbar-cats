/*
 * A hand on the mouse and the keyboard, through KWin's fake-input protocol.
 *
 *     point <x,y,seconds | down | up | click | right | wheel,notches[,events] |
 *            swipe,x,y,seconds>...
 *     point key <code[,code...][:seconds]>...
 *     point type <text>
 *
 * Positions are logical pixels across all screens. To drag, give the down, the
 * way and the up in one run. Key codes are those of linux/input-event-codes.h;
 * codes joined by commas are held together, for as long as it says. A wheel turns towards the user, or
 * away with fewer than 0 notches. It sends an event a notch, or as many as it is
 * told, as a touchpad does with less than a notch in each. For its own windows
 * KWin rounds each down to a 15th of a notch, and so drops smaller ones. A swipe
 * is a finger that goes down where the pointer is, and up at x,y. Text is typed as
 * on a US keyboard, so it can only hold what is on one.
 */
#include <math.h>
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
/* What KWin makes of one notch of a real wheel. */
#define NOTCH 15

/* What the keys from KEY_1, KEY_Q, KEY_A and KEY_Z on say, alone and with Shift. */
static const struct { int first; const char *plain, *shifted; } rows[] = {
    {KEY_1, "1234567890-=", "!@#$%^&*()_+"},
    {KEY_Q, "qwertyuiop[]", "QWERTYUIOP{}"},
    {KEY_A, "asdfghjkl;'`", "ASDFGHJKL:\"~"},
    {KEY_BACKSLASH, "\\zxcvbnm,./", "|ZXCVBNM<>?"},
    {KEY_SPACE, " ", ""},
};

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

static void turn(double notches, int events)
{
    for (int i = 0; i < events; i++) {
        org_kde_kwin_fake_input_axis(input, WL_POINTER_AXIS_VERTICAL_SCROLL,
                                     wl_fixed_from_double(notches * NOTCH / events));
        wait_us(PRESS_US / 2);
    }
}

static void swipe(double x, double y, double to_x, double to_y, double seconds)
{
    int steps = seconds * STEPS_PER_SECOND;

    org_kde_kwin_fake_input_touch_down(input, 0, wl_fixed_from_double(x), wl_fixed_from_double(y));
    org_kde_kwin_fake_input_touch_frame(input);
    for (int i = 1; i <= steps; i++) {
        wait_us(1000000 / STEPS_PER_SECOND);
        org_kde_kwin_fake_input_touch_motion(input, 0,
                                             wl_fixed_from_double(x + (to_x - x) * i / steps),
                                             wl_fixed_from_double(y + (to_y - y) * i / steps));
        org_kde_kwin_fake_input_touch_frame(input);
    }
    org_kde_kwin_fake_input_touch_up(input, 0);
    org_kde_kwin_fake_input_touch_frame(input);
}

static int write_text(const char *text)
{
    for (; *text; text++) {
        int key = 0, shift = 0;

        for (unsigned i = 0; i < sizeof rows / sizeof *rows && !key; i++) {
            const char *at = strchr(rows[i].plain, *text);
            if (!at && (at = strchr(rows[i].shifted, *text))) {
                shift = 1;
                key = rows[i].first + (at - rows[i].shifted);
            } else if (at)
                key = rows[i].first + (at - rows[i].plain);
        }
        if (!key) {
            fprintf(stderr, "point: there is no key for %c\n", *text);
            return 1;
        }
        if (shift)
            org_kde_kwin_fake_input_keyboard_key(input, KEY_LEFTSHIFT, 1);
        org_kde_kwin_fake_input_keyboard_key(input, key, 1);
        wait_us(PRESS_US / 4);
        org_kde_kwin_fake_input_keyboard_key(input, key, 0);
        if (shift)
            org_kde_kwin_fake_input_keyboard_key(input, KEY_LEFTSHIFT, 0);
        wait_us(PRESS_US / 4);
    }
    return 0;
}

static void type(char *chord)
{
    int keys[MAX_KEYS], count = 0;
    char *held = strchr(chord, ':');

    if (held)
        *held++ = 0;
    for (char *key = strtok(chord, ","); key && count < MAX_KEYS; key = strtok(NULL, ","))
        keys[count++] = atoi(key);
    for (int i = 0; i < count; i++)
        org_kde_kwin_fake_input_keyboard_key(input, keys[i], 1);
    wait_us(held ? atof(held) * 1000000 : PRESS_US);
    while (count--)
        org_kde_kwin_fake_input_keyboard_key(input, keys[count], 0);
}

int main(int argc, char **argv)
{
    double x = 0, y = 0, to_x, to_y, seconds, notches;
    int events;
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

    if (argc == 3 && strcmp(argv[1], "type") == 0)
        return write_text(argv[2]);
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
        else if (sscanf(step, "wheel,%lf,%d", &notches, &events) == 2)
            turn(notches, events);
        else if (sscanf(step, "wheel,%lf", &notches) == 1)
            turn(notches, ceil(fabs(notches)));
        else if (sscanf(step, "swipe,%lf,%lf,%lf", &to_x, &to_y, &seconds) == 3)
            swipe(x, y, to_x, to_y, seconds);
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
