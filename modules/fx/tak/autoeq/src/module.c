/* tak/autoeq: Master AutoDigiEQ headphone calibration FX (13-band stereo biquad cascade).
   Never rename module id (`tak/autoeq`) or effect id (`autoeq`). */
#include <dk/core/module.h>
#if __has_include(<dk/page/gen/page_consts.h>)
#include <dk/page/gen/page_consts.h>
#else
#include <dk/gen/page_consts.h>
#endif
#include <dk/platform/settings.h>
#include <dk/platform/ui.h>
#include "autoeq.h"
#include "module_ids.h"
#include "preset_names.h"

#define AUTOEQ_DEFAULT 1

/* Settings choose the default at init. PROF remains the live, kit-owned value. */
static dk_settings *settings;
static dk_ui *ui;
static uint8_t selected;
static const char key[] = "mode-v2";

_Static_assert(AUTOEQ_DEFAULT >= 0 && AUTOEQ_DEFAULT < AUTOEQ_PROFILES, "invalid default preset");
_Static_assert(sizeof(preset_rows) / sizeof(*preset_rows) == AUTOEQ_PROFILES, "wrong bank size");

static void choose(void *arg, int32_t slot)
{
    if ((uint32_t)slot >= AUTOEQ_PROFILES)
        return;
    uint8_t value = (uint8_t)slot;
    if (!settings || dk_settings_put(settings, key, &value, sizeof(value)) != DK_OK) {
        dk_ui_message(ui, "PRESET NOT SAVED", "USE PROF ON AEQ");
        return;
    }
    selected = value;
    dk_ui_menu_refresh((dk_ui_menu *)arg);
    dk_ui_message(ui, "NEW KIT DEFAULT SAVED", "AFTER RESTART");
}

static void menu(dk_module_ctx *ctx, dk_ui_menu *m)
{
    (void)ctx;
    if (!settings || !ui) {
        dk_ui_menu_add_text(m, "USE PROF ON AEQ");
        return;
    }
    dk_ui_menu_add_text(m, "AUTODIGIEQ / NEW KITS");
    for (int32_t i = 0; i < AUTOEQ_PROFILES; ++i) {
        const char *name = preset_rows[i] + (selected == i ? 0 : 2);
        dk_ui_menu_add_action(m, name, choose, m, i);
    }
}

static int32_t init(dk_module_ctx *ctx)
{
    selected = AUTOEQ_DEFAULT;
    if (dk_ui_open(ctx, &ui) != DK_OK)
        ui = 0;
    if (dk_settings_open(ctx, &settings) == DK_OK) {
        uint8_t saved;
        if (dk_settings_get(settings, key, &saved, sizeof(saved)) == 1 && saved < AUTOEQ_PROFILES)
            selected = saved;
    } else {
        settings = 0;
    }

    dk_fx *fx = dk_fx_add(ctx, DK_FX_ID_AUTOEQ, "AutoDigiEQ", "AEQ");
    dk_fx_set_routes(fx, DK_ROUTE_MASTER, DK_ROUTE_MASTER);
    dk_fx_set_mix(fx, 127);

    dk_page *p = dk_fx_add_page(fx, "AutoDigiEQ", "AEQ");
    /* The FX service picks the nearest named frame on the same scale as the DSP. */
    dk_param *preset = dk_fx_page_add_param(p, "Headphone preset", "PROF", DK_PERCENT, 0.0f, 1.0f, (float)selected);
    dk_fx_param_set_glyph(preset, &preset_names);
    dk_fx_page_add_param(p, "Preamp Trim", "PRE", DK_BIPOLAR, -6.4f, 6.3f, 0.0f);
    dk_fx_page_add_param(p, "EQ Amount", "AMT", DK_PERCENT, 0.0f, 1.0f, 1.0f);
    dk_fx_page_add_param(p, "Limiter", "LIM", DK_PERCENT, 0.0f, 1.0f, 1.0f);
    return DK_OK;
}

const dk_module_def dk_module = {.init = init, .menu = menu};
