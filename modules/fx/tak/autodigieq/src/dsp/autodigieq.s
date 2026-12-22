// tak/autodigieq: 13-band stereo parametric AutoDigiEQ for headphones on the Master FX bus.
// Stereo biquads feed a ramped, headroom-compensated 105 Hz bass shelf.
// AMT blends dry and corrected audio before the always-on soft knee.
// The kit's native MIX controls the whole return, including the limiter.
//
// I3 = state record, I5 = aligned dry block base. M2 advances one stereo pair.
// SIMD data loads/stores use aligned interleaved pairs. Profile coefficients stay scalar
// in the generated table and are broadcast to the two processing elements per section.

#include "dk_fx.inc"
#include "dsp/util/exp2.inc"
#include "autodigieq.h"
#include "profiles_gen.inc"

// Wet sanitization and the original wet/dry mix, rounded once per operation.
// R11 tracks the largest raw wet magnitude per lane so non-finite data can reset the cascade.
#define ADQ_BLEND \
    R2 = DM(I4, M2); \
    R1 = R2 AND R9, R0 = DM(I0, M2); \
    R11 = MAX(R11, R1); \
    COMP(R1, R10); \
    IF GT R2 = PASS R3; \
    F1 = F12 - F5; \
    F0 = F0 * F1; \
    F2 = F2 * F5; \
    F0 = F0 + F2; \
    F5 = F5 + F6

.SECTION/PM seg_pmco;
.GLOBAL _autodigieq_process;

// R4 = state, R8 = dk_fx_in, R12 = params, I13 = return address
_autodigieq_process:
    I3 = R4;
    DM(ADQ_RET, I3) = I13;
    DM(ADQ_FXIN, I3) = R8;
    DM(ADQ_PARAMS, I3) = R12;

    DM(ADQ_SAVE_MODE1, I3) = MODE1;
    DM(ADQ_SAVE_S0, I3) = S0;
    DM(ADQ_SAVE_S0 + 1, I3) = S1;
    DM(ADQ_SAVE_S0 + 2, I3) = S2;
    DM(ADQ_SAVE_S0 + 3, I3) = S3;
    DM(ADQ_SAVE_S0 + 4, I3) = S4;
    DM(ADQ_SAVE_S0 + 5, I3) = S5;
    DM(ADQ_SAVE_S0 + 6, I3) = S6;
    DM(ADQ_SAVE_S0 + 7, I3) = S7;
    DM(ADQ_SAVE_S0 + 8, I3) = S8;
    DM(ADQ_SAVE_S0 + 9, I3) = S9;
    DM(ADQ_SAVE_S0 + 10, I3) = S10;
    DM(ADQ_SAVE_S0 + 11, I3) = S11;
    DM(ADQ_SAVE_S0 + 12, I3) = S12;
    DM(ADQ_SAVE_S0 + 13, I3) = S13;
    DM(ADQ_SAVE_S0 + 14, I3) = S14;
    DM(ADQ_SAVE_S0 + 15, I3) = S15;

    R0 = I3;
    R1 = ADQ_SIMD_START_B + 4;
    R0 = R0 + R1;
    R1 = 0xfffffff8;
    R0 = R0 AND R1;
    I5 = R0;
    R0 = 2;
    M2 = R0;

    // ---- 1. Read, sanitize & clamp parameters ----
    R9 = 0x7fffffff;
    R10 = 0x7f7fffff;                     // max finite magnitude
    I1 = R12;

    R0 = DM(AUTODIGIEQ_PROF_WORD, I1);
    R1 = R0 AND R9;
    COMP(R1, R10);
    IF GT R0 = R0 XOR R0;                 // non-finite slot -> Flat
    R1 = 0;
    R0 = MAX(R0, R1);
    R1 = 0x40e00000;                      // at most slot 7
    R0 = MIN(R0, R1);
    // Round to the nearest frame, ties up. Two millionths cover FX float
    // conversion error, well below one 8.8 encoder unit (1 / 32512).
    R1 = 0x3f000020;
    F0 = F0 + F1;
    R2 = TRUNC F0;

    R0 = DM(AUTODIGIEQ_PRE_WORD, I1);
    R1 = R0 AND R9;
    COMP(R1, R10);
    IF GT R0 = R0 XOR R0;                 // non-finite PRE -> 0.0f
    R1 = 0xc1400000;                      // -12.0f dB
    F0 = MAX(F0, F1);
    R1 = 0x40c9999a;                      // +6.3f dB
    F0 = MIN(F0, F1);
    R1 = 0x3e2a1d4f;                      // 1 / (20 * log10(2)) = 0.166096405
    F0 = F0 * F1;
    DK_EXP2(F3, F0, R5, F4, R6, F6);      // F3 = 10^(pre_db / 20)

    R15 = DM(AUTODIGIEQ_AMT_WORD, I1);
    R1 = R15 AND R9;
    COMP(R1, R10);
    R1 = 0x3f800000;                      // 1.0f
    IF GT R15 = PASS R1;                  // non-finite AMT -> 1.0f
    R1 = 0;
    F15 = MAX(F15, F1);
    R1 = 0x3f800000;                      // 1.0f
    F15 = MIN(F15, F1);                   // F15 = amt_target in [0.0f, 1.0f]

    // Each record occupies 96 words (384 bytes).
    R0 = _adq_profiles;
    R5 = ASHIFT R2 BY 8;
    R6 = ASHIFT R2 BY 7;
    R0 = R0 + R5;
    R0 = R0 + R6;
    I4 = R0;
    R4 = DM(I4, M6);                      // profile preamp_lin, then the first section
    F3 = F3 * F4;                         // F3 = target_gain
    I1 = I4;

    // Reset the paired delay state on startup, a profile switch, or a non-finite block.
    R5 = DM(ADQ_INIT, I3);
    R6 = 0x41445134;                      // "ADQ4" marks the live-shelf state layout
    COMP(R5, R6);
    IF NE JUMP _adq_reset;
    R5 = DM(ADQ_PROF, I3);
    COMP(R2, R5);
    IF EQ JUMP _adq_prof_ready;

_adq_reset:
    R0 = I5;
    R1 = ADQ_DELAYS_B;
    R0 = R0 + R1;
    I4 = R0;
    R0 = 0;
    DM(ADQ_PROF, I3) = R2;
    DM(ADQ_INIT, I3) = R6;
    DM(ADQ_GAIN, I3) = R0;                // fade in from zero
    DM(ADQ_AMT, I3) = R15;
    R1 = 0xbf800000;
    DM(ADQ_DIRECT, I3) = R1;              // start at the new shelf on sample zero
    DM(ADQ_LOW, I3) = R0;
    LCNTR = AUTODIGIEQ_BANDS, DO _adq_clear_band UNTIL LCE;
        DM(I4, M6) = R0;
        DM(I4, M6) = R0;
        DM(I4, M6) = R0;
_adq_clear_band: DM(I4, M6) = R0;

    DM(I4, M6) = R0;                      // additional low-pass state L/R
    DM(I4, M6) = R0;

_adq_prof_ready:
    DM(ADQ_AMT_TARGET, I3) = R15;
    // Interleave the planar input.
    I4 = DM(ADQ_FXIN, I3);
    R0 = DM(DK_FX_IN_W_IN, I4);
    I0 = R0;
    R1 = 128;                            // DK_BLOCK float32 samples per channel
    R0 = R0 + R1;
    I4 = R0;
    I2 = I5;
    LCNTR = DK_BLOCK, DO _adq_interleave UNTIL LCE;
        R0 = DM(I0, M6);
        R1 = DM(I4, M6);
        DM(I2, M6) = R0;
_adq_interleave: DM(I2, M6) = R1;

    // Sanitize the dry pairs, applying the same PRE ramp to both wet lanes.
    R4 = DM(ADQ_GAIN, I3); S4 = R4;
    F7 = F3 - F4;
    R6 = 0x3d000000;                      // 1 / DK_BLOCK
    F7 = F7 * F6; S7 = R7;
    DM(ADQ_GAIN, I3) = R3;
    I0 = I5;
    R0 = I5;
    R1 = ADQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    R3 = 0; S3 = R3;
    R9 = 0x7fffffff; S9 = R9;
    R10 = 0x7f7fffff; S10 = R10;
    R11 = 0; S11 = R11;

    BIT SET MODE1 0x200000;
    NOP;
    LCNTR = DK_BLOCK, DO _adq_gain_end UNTIL LCE;
        R0 = DM(0, I0);
        R1 = R0 AND R9;
        R11 = MAX(R11, R1);
        COMP(R1, R10);
        IF GT R0 = PASS R3;
        F0 = F0 * F4, DM(I0, M2) = R0;
        F4 = F4 + F7;
_adq_gain_end: DM(I4, M2) = F0;
    BIT CLR MODE1 0x200000;
    NOP;
    R0 = S11;
    R11 = MAX(R11, R0);
    DM(ADQ_INPUT_MAG, I3) = R11;

    R2 = DM(ADQ_PROF, I3);
    R0 = AUTODIGIEQ_FLAT_PROF;
    COMP(R2, R0);
    IF EQ JUMP _adq_output;

    // Each section runs in place on the interleaved wet block (PRM, SIMD mode).
    // Five multiplies per pair, with the next pair primed across loop iterations.
    // Keep the SDK biquad float32 evaluation order, including both feedback subtracts.
    R0 = I5;
    R1 = ADQ_DELAYS_B;
    R0 = R0 + R1;
    I2 = R0;
    R3 = AUTODIGIEQ_BANDS;
_adq_band:
    F5 = DM(I1, M6); S5 = R5;             // b0
    F6 = DM(I1, M6); S6 = R6;             // b1
    F7 = DM(I1, M6); S7 = R7;             // b2
    F1 = DM(I1, M6); S1 = R1;             // a1
    F2 = DM(I1, M6); S2 = R2;             // a2
    R0 = I5;
    R4 = ADQ_WET_B;
    R0 = R0 + R4;
    I4 = R0;
    I0 = R0;

    BIT SET MODE1 0x200000;
    NOP;
    F15 = DM(0, I2);                      // s1 left/right
    F8 = DM(2, I2);                       // s2 left/right
    F0 = DM(I4, M2);
    F9 = F0 * F5;
    F13 = F0 * F6;
    F10 = F0 * F7, F0 = DM(I4, M2);
    LCNTR = DK_BLOCK - 2, DO _adq_pair_end UNTIL LCE;
        F9 = F0 * F5, F4 = F9 + F15;                     // y and next b0*x
        F13 = F0 * F6, F8 = F8 + F13, DM(I0, M2) = F4;   // s2 + b1*x, next b1*x
        F14 = F1 * F4;                                   // a1*y
        F14 = F2 * F4, F15 = F8 - F14;                   // a2*y and s1 update
_adq_pair_end: F10 = F0 * F7, F8 = F10 - F14, F0 = DM(I4, M2); // s2 update, next b2*x, load x[n+2]
    // Two tail pairs finish the pipeline without reading beyond the wet block.
    F9 = F0 * F5, F4 = F9 + F15;
    F13 = F0 * F6, F8 = F8 + F13, DM(I0, M2) = F4;
    F14 = F1 * F4;
    F14 = F2 * F4, F15 = F8 - F14;
    F10 = F0 * F7, F8 = F10 - F14;
    F4 = F9 + F15;
    F8 = F8 + F13, DM(I0, M2) = F4;
    F14 = F1 * F4;
    F14 = F2 * F4, F15 = F8 - F14;
    F8 = F10 - F14;
    DM(I2, M2) = F15;
    DM(I2, M2) = F8;
    BIT CLR MODE1 0x200000;
    NOP;
    R3 = R3 - 1;
    IF NE JUMP _adq_band;

    // I1 now points at the first pair of shelf gains, I2 at the paired delay.
    I4 = DM(ADQ_PARAMS, I3);
    R0 = DM(AUTODIGIEQ_BASS_WORD, I4);
    R9 = 0x7fffffff;
    R10 = 0x7f7fffff;
    R1 = R0 AND R9;
    COMP(R1, R10);
    IF GT R0 = R0 XOR R0;
    R1 = 0;
    R0 = MAX(R0, R1);
    R1 = 0x40c00000;                      // 0 to +6 dB
    R0 = MIN(R0, R1);
    F0 = F0 + F0;
    R1 = 0x3f000020;
    F0 = F0 + F1;
    R0 = TRUNC F0;
    R0 = ASHIFT R0 BY 3;                  // 8 bytes per half-dB step
    R1 = I1;
    R0 = R0 + R1;
    I1 = R0;
    R0 = DM(I1, M6);
    R1 = DM(I1, M6);
    R4 = DM(ADQ_DIRECT, I3);
    R5 = DM(ADQ_LOW, I3);
    DM(ADQ_DIRECT, I3) = R0;
    DM(ADQ_LOW, I3) = R1;
    R3 = 0;
    COMP(R4, R3);
    IF GE JUMP _adq_shelf_ready;
    R4 = R0;
    R5 = R1;
_adq_shelf_ready:
    S4 = R4; S5 = R5;
    F0 = F0 - F4;
    F1 = F1 - F5;
    R6 = 0x3d000000;
    F7 = F0 * F6; S7 = R7;
    F8 = F1 * F6; S8 = R8;
    R6 = 0x3bdfa7e7; S6 = R6;            // tan(pi*105/48000) / (1 + tan(pi*105/48000))
    R0 = I5;
    R1 = ADQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    I0 = R0;
    // Topology-preserving one-pole lowpass: v = a*(x-z), low = z+v, z = low+v.
    // Both gains interpolate together. Keep the pole running at zero boost.
    BIT SET MODE1 0x200000;
    NOP;
    F2 = DM(0, I2);
    LCNTR = DK_BLOCK, DO _adq_shelf_end UNTIL LCE;
        F0 = DM(I4, M2);
        F1 = F0 - F2;
        F1 = F1 * F6;
        F0 = F0 * F4;
        F3 = F2 + F1;
        F2 = F3 + F1;
        F3 = F3 * F5;
        F0 = F0 + F3;
        F4 = F4 + F7;
_adq_shelf_end: F5 = F5 + F8, DM(I0, M2) = F0;
    DM(0, I2) = F2;
    BIT CLR MODE1 0x200000;
    NOP;

_adq_output:
    R9 = 0x7fffffff; S9 = R9;
    R10 = 0x7f7fffff; S10 = R10;
    R12 = 0x3f800000; S12 = R12;          // 1.0f
    R11 = DM(ADQ_INPUT_MAG, I3); S11 = R11;
    R3 = 0; S3 = R3;
    R14 = DM(ADQ_CLIP_CNT, I3); S14 = R3;

    R5 = DM(ADQ_AMT, I3); S5 = R5;
    R0 = DM(ADQ_AMT_TARGET, I3);
    DM(ADQ_AMT, I3) = R0;
    F6 = F0 - F5;
    R1 = 0x3d000000;                      // 1 / DK_BLOCK
    F6 = F6 * F1; S6 = R6;

    I0 = I5;
    R0 = I5;
    R1 = ADQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    I2 = R0;

    R13 = 0x3f666666; S13 = R13;          // knee starts at 0.90
    R15 = 0x3e4ac083; S15 = R15;          // knee width w = 0.198
    R7 = 0x40219dbd; S7 = R7;             // 1 / (2*w)
    R4 = 0x3f7fbe77; S4 = R4;             // ceiling 0.999
    BIT SET MODE1 0x200000;
    NOP;
    LCNTR = DK_BLOCK, DO _adq_soft_end UNTIL LCE;
        ADQ_BLEND;
        F8 = ABS F0;
        F2 = F8 - F13;
        F2 = MIN(F2, F15);                // t = min(|x| - 0.90, w)
        F1 = F2 * F7;
        F1 = F12 - F1;
        F2 = F2 * F1;                     // t * (1 - t/(2*w))
        F2 = F13 + F2;
        F2 = MIN(F2, F4);
        F1 = -F2;
        F0 = PASS F0;
        IF LT F2 = PASS F1;
        COMP(F8, F13);
        IF GT F0 = PASS F2;
        COMP(F8, F13);
        IF GT R14 = R14 + 1;
_adq_soft_end: DM(I2, M2) = F0;
    BIT CLR MODE1 0x200000;
    NOP;
    R0 = S14;
    R14 = R14 + R0;
    DM(ADQ_CLIP_CNT, I3) = R14;
    R0 = S11;
    R11 = MAX(R11, R0);
    COMP(R11, R10);
    IF GT DM(ADQ_INIT, I3) = R3;

    I1 = DM(ADQ_FXIN, I3);
    R0 = I5;
    R1 = ADQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    R0 = DM(DK_FX_IN_W_OUT, I1);
    I0 = R0;
    R1 = 128;
    R0 = R0 + R1;
    I1 = R0;
    LCNTR = DK_BLOCK, DO _adq_deinterleave_end UNTIL LCE;
        R0 = DM(I4, M6);
        R1 = DM(I4, M6);
        DM(I0, M6) = R0;
_adq_deinterleave_end: DM(I1, M6) = R1;

    S0 = DM(ADQ_SAVE_S0, I3);
    S1 = DM(ADQ_SAVE_S0 + 1, I3);
    S2 = DM(ADQ_SAVE_S0 + 2, I3);
    S3 = DM(ADQ_SAVE_S0 + 3, I3);
    S4 = DM(ADQ_SAVE_S0 + 4, I3);
    S5 = DM(ADQ_SAVE_S0 + 5, I3);
    S6 = DM(ADQ_SAVE_S0 + 6, I3);
    S7 = DM(ADQ_SAVE_S0 + 7, I3);
    S8 = DM(ADQ_SAVE_S0 + 8, I3);
    S9 = DM(ADQ_SAVE_S0 + 9, I3);
    S10 = DM(ADQ_SAVE_S0 + 10, I3);
    S11 = DM(ADQ_SAVE_S0 + 11, I3);
    S12 = DM(ADQ_SAVE_S0 + 12, I3);
    S13 = DM(ADQ_SAVE_S0 + 13, I3);
    S14 = DM(ADQ_SAVE_S0 + 14, I3);
    S15 = DM(ADQ_SAVE_S0 + 15, I3);
    MODE1 = DM(ADQ_SAVE_MODE1, I3);
    NOP;
    I13 = DM(ADQ_RET, I3);
    R0 = DK_FX_OK;
    NOP;
    NOP;
    NOP;
    JUMP (M13, I13);

.SECTION/DM seg_dmda;
// dk_fx_desc: magic, contract, n_params, state_bytes, max_call_depth, stack_bytes.
.GLOBAL _autodigieq_desc;
.VAR _autodigieq_desc = DK_FX_MAGIC;
.VAR _autodigieq_desc1 = DK_FX_V1;
.VAR _autodigieq_desc2 = AUTODIGIEQ_KNOBS;
.VAR _autodigieq_desc3 = ADQ_STATE_BYTES;
.VAR _autodigieq_desc4 = 0;
.VAR _autodigieq_desc5 = 0;
