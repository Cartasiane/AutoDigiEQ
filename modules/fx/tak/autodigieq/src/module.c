/* AutoDigiEQ master headphone correction. */
#include <dk/core/module.h>
#if __has_include(<dk/page/gen/page_consts.h>)
#include <dk/page/gen/page_consts.h>
#else
#include <dk/gen/page_consts.h>
#endif
#include <dk/platform/settings.h>
#include <dk/platform/ui.h>
#include "autodigieq.h"
#include "module_ids.h"
#include "preset_names.h"

#define AUTODIGIEQ_DEFAULT 1

/* A saved slot applies only to the same ordered set of headphones. Live values
 * belong to the kit, so the Settings action changes new-kit defaults only. */
static dk_settings *settings;
static dk_ui *ui;
static uint32_t selected, count, identity;
static const char key[] = "preset-set";

static void choose(void *arg, int32_t slot)
{
    if ((uint32_t)slot >= count)
        return;
    const uint32_t value[2] = {identity, (uint32_t)slot};
    if (!settings || dk_settings_put(settings, key, value, sizeof(value)) != DK_OK) {
        dk_ui_message(ui, "PRESET NOT SAVED", "TURN E ON ADQ");
        return;
    }
    selected = (uint32_t)slot;
    dk_ui_menu_refresh((dk_ui_menu *)arg);
    dk_ui_message(ui, "NEW KIT DEFAULT SAVED", "AFTER RESTART");
}

static void menu(dk_module_ctx *ctx, dk_ui_menu *m)
{
    (void)ctx;
    if (!settings || !ui) {
        dk_ui_menu_add_text(m, "TURN E ON ADQ");
        return;
    }
    dk_ui_menu_add_text(m, "NEW KITS AFTER RESTART");
    for (uint32_t i = 0; i < count; ++i) {
        const char *name = preset_data.rows[i] + (selected == i ? 0 : 2);
        dk_ui_menu_add_action(m, name, choose, m, (int32_t)i);
    }
}

static int32_t init(dk_module_ctx *ctx)
{
    /* These fields also come from the browser's fixed-size data block. They
     * must be read from that block even when the compiler sees a constant. */
    count = *(const volatile uint32_t *)&preset_data.count;
    identity = *(const volatile uint32_t *)&preset_data.id;
    if (count < 2 || count > AUTODIGIEQ_PROFILES)
        return DK_E_FORMAT;
    preset_names.frame_count = (uint16_t)count;
    selected = AUTODIGIEQ_DEFAULT;
    if (dk_ui_open(ctx, &ui) != DK_OK)
        ui = 0;
    if (dk_settings_open(ctx, &settings) == DK_OK) {
        uint32_t saved[2];
        if (dk_settings_get(settings, key, saved, sizeof(saved)) == (int32_t)sizeof(saved) &&
            saved[0] == identity && saved[1] < count)
            selected = saved[1];
    } else {
        settings = 0;
    }

    dk_fx *fx = dk_fx_add(ctx, DK_FX_ID_AUTODIGIEQ_SET, "AutoDigiEQ", "ADQ");
    dk_fx_set_routes(fx, DK_ROUTE_MASTER, DK_ROUTE_MASTER);
    dk_fx_set_mix(fx, 127);
    dk_page *p = dk_fx_add_page(fx, "AutoDigiEQ", "ADQ");

    /* The FX API assigns A through G in order. A, B and F hold static artwork.
     * E's scrolling list uses the same nearest-frame rule as the DSP. */
    dk_fx_param_set_glyph(dk_fx_page_add_param(p, "Turn E for presets", " ", DK_PERCENT, 0, 1, 0), &heading);
    dk_fx_param_set_glyph(dk_fx_page_add_param(p, "Turn E for presets", " ", DK_PERCENT, 0, 1, 0), &divider_top);
    dk_fx_param_set_glyph(dk_fx_page_add_param(p, "Bass boost", "BASS", DK_PERCENT, 0, 6, 0), &bass);
    dk_fx_page_add_param(p, "EQ amount", "AMT", DK_PERCENT, 0, 1, 1);
    dk_fx_param_set_glyph(dk_fx_page_add_param(p, "Preset", " ", DK_PERCENT, 0, (float)(count - 1), (float)selected),
                          &preset_names);
    dk_fx_param_set_glyph(dk_fx_page_add_param(p, "Turn E for presets", " ", DK_PERCENT, 0, 1, 0), &divider_bottom);
    dk_fx_page_add_param(p, "Preamp trim", "PRE", DK_BIPOLAR, -6.4f, 6.3f, 0.0f);
    return DK_OK;
}

const dk_module_def dk_module = {.init = init, .menu = menu};
