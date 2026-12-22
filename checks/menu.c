/* Run the actual module initializer and menu callbacks against in-memory SDK handles. */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "module.c"

static uint32_t stored[2];
static int read_result, write_result, unavailable, menu_count, last, knob, start, writes, notice;
static dk_ui_action_fn *actions[AUTODIGIEQ_PROFILES];
static void *context;
static int handles[6];
#define HANDLE(type, n) ((type *)&handles[n])

int32_t dk_ui_open(dk_module_ctx *ctx, dk_ui **out) {
    *out = HANDLE(dk_ui, 0);
    return unavailable == 1 ? DK_E_MISSING : DK_OK;
}
int32_t dk_settings_open(dk_module_ctx *ctx, dk_settings **out) {
    *out = HANDLE(dk_settings, 1);
    return unavailable == 2 ? DK_E_MISSING : DK_OK;
}
int32_t dk_settings_get(dk_settings *s, const char *k, void *v, uint32_t cap) {
    assert(s == HANDLE(dk_settings, 1) && !strcmp(k, "preset-set") && cap == sizeof(stored));
    if (read_result == sizeof(stored)) memcpy(v, stored, sizeof(stored));
    return read_result;
}
int32_t dk_settings_put(dk_settings *s, const char *k, const void *v, uint32_t n) {
    assert(s == HANDLE(dk_settings, 1) && !strcmp(k, "preset-set") && n == sizeof(stored));
    writes++;
    if (write_result == DK_OK) {
        memcpy(stored, v, sizeof(stored));
        read_result = sizeof(stored);
    }
    return write_result;
}
int32_t dk_ui_message(dk_ui *u, const char *title, const char *line) {
    assert(u == HANDLE(dk_ui, 0));
    notice = strstr(title,"NOT SAVED") ? -1 : 1;
    return 0;
}
void dk_ui_menu_add_text(dk_ui_menu *m, const char *text) {
    assert(strlen(text) < DK_UI_ROW);
}
void dk_ui_menu_add_action(dk_ui_menu *m, const char *text, dk_ui_action_fn *fn, void *arg, int32_t i) {
    assert(i == menu_count++ && i < AUTODIGIEQ_PROFILES && arg == m);
    assert(strlen(text) < DK_UI_ROW && strlen(text) > 0);
    if (text[0] == '*') { assert(last == -1); last = i; }
    actions[i] = fn;
    context = arg;
}
void dk_ui_menu_refresh(dk_ui_menu *m) {
    last = -1;
    menu_count = 0;
    dk_module.menu(NULL, m);
}
dk_fx *dk_fx_add(dk_module_ctx *ctx, uint32_t id, const char *name, const char *tab) {
    assert(!strcmp(name, "AutoDigiEQ") && !strcmp(tab, "ADQ"));
    return HANDLE(dk_fx, 2);
}
void dk_fx_set_routes(dk_fx *fx, uint32_t allowed, uint32_t def) {
    assert(allowed == DK_ROUTE_MASTER && def == DK_ROUTE_MASTER);
}
void dk_fx_set_mix(dk_fx *fx, uint32_t def) { assert(def == 127); }
dk_page *dk_fx_add_page(dk_fx *fx, const char *name, const char *tab) {
    assert(!strcmp(name, "AutoDigiEQ") && !strcmp(tab, "ADQ"));
    return HANDLE(dk_page, 3);
}
dk_param *dk_fx_page_add_param(dk_page *p, const char *name, const char *abbr, uint32_t kind,
                               float lo, float hi, float def) {
    const char *shorts[] = {" ", " ", "BASS", "AMT", " ", " ", "PRE"};
    assert(knob < AUTODIGIEQ_KNOBS && !strcmp(abbr, shorts[knob]));
    assert(lo < hi && lo <= def && def <= hi);
    if (knob == AUTODIGIEQ_PROF_WORD) {
        assert(lo == 0 && hi == preset_data.count - 1);
        start = (int)def;
    } else if (knob == AUTODIGIEQ_BASS_WORD) {
        assert(lo == 0 && hi == 6 && def == 0);
    } else if (knob == AUTODIGIEQ_PRE_WORD) {
        assert(lo == -6.4f && hi == 6.3f && def == 0 && kind == DK_BIPOLAR);
    } else if (knob == AUTODIGIEQ_AMT_WORD) {
        assert(lo == 0 && hi == 1 && def == 1);
    }
    knob++;
    return HANDLE(dk_param, 4);
}
void dk_fx_param_set_glyph(dk_param *p, const dk_glyph *g) {
    const unsigned frames[] = {1, 1, 13, 0, preset_data.count, 1, 0};
    unsigned n = frames[knob - 1];
    assert(g->w <= 64 && g->h <= 32 && g->frame_count == n && g->frames);
    if (knob - 1 == AUTODIGIEQ_PROF_WORD) {
        assert(g->w == 44 && g->h == 32);
        for (unsigned i = 0; i < g->w * n; ++i) assert(!(g->frames[i] & 0xf800007f));
    }
    for (int raw = 0; raw <= 32512; raw++)
        assert(dk_glyph_frame_at(g, raw, 0, 32512) == ((unsigned)raw * (n - 1) + 16256) / 32512);
}
static void boot(int expected) {
    knob = 0;
    assert(dk_module.init(NULL) == DK_OK && knob == AUTODIGIEQ_KNOBS && start == expected);
    dk_ui_menu_refresh(HANDLE(dk_ui_menu, 5));
    assert(menu_count == (unavailable ? 0 : (int)preset_data.count));
    assert(last == (unavailable ? -1 : expected));
}
int main(int argc, char **argv) {
    assert(argc == 2);
    int initial = atoi(argv[1]);
    read_result = DK_E_SET_NOKEY;
    boot(initial);
    const int n = (int)preset_data.count;
    assert(n >= 2 && n <= AUTODIGIEQ_PROFILES);
    for (int i = 0; i < n; ++i) {
        actions[i](context, i);
        assert(stored[0] == preset_data.id && stored[1] == i && last == i && notice == 1);
        boot(i);
    }
    choose(context, -1);
    choose(context, n);
    assert(writes == n);
    write_result = DK_E_SET_FULL;
    actions[0](context, 0);
    assert(last == n - 1 && stored[1] == n - 1 && notice == -1);
    boot(n - 1);
    for (int i = n; i <= 255; i++) { stored[1] = i; boot(initial); }
    stored[1] = 0;
    stored[0] ^= 1;
    boot(initial);
    stored[0] = preset_data.id;
    for (read_result = 0; read_result < (int)sizeof(stored); read_result++) boot(initial);
    read_result = DK_E_SET_OFF;
    boot(initial);
    unavailable = 1;
    boot(initial);
    unavailable = 2;
    boot(initial);
    printf("PASS %d presets, initial slot %d\n", n, initial);
}
