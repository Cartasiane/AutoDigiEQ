// tak/autoeq: 10-band stereo parametric AutoEQ for headphones on the Master FX bus.
// The planar input becomes interleaved dry and wet blocks. Each transposed direct-form II
// section updates independent left/right delay pairs. The output blends with ramped AMT,
// applies the selected limiter, and returns to planar layout.
//
// I3 = state record, I5 = aligned dry block base. M2 advances one stereo pair.
// SIMD data loads/stores use aligned interleaved pairs. Profile coefficients stay scalar
// in the generated table and are broadcast to the two processing elements per section.

#include "dk_fx.inc"
#include "dsp/util/exp2.inc"
#include "autoeq.h"
#include "profiles_gen.inc"

// Wet sanitization and the original wet/dry mix, rounded once per operation.
// R11 tracks the largest raw wet magnitude per lane so non-finite data can reset the cascade.
#define AEQ_BLEND \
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
.GLOBAL _autoeq_process;

// R4 = state, R8 = dk_fx_in, R12 = params, I13 = return address
_autoeq_process:
    I3 = R4;
    DM(AEQ_RET, I3) = I13;
    DM(AEQ_FXIN, I3) = R8;
    DM(AEQ_PARAMS, I3) = R12;

    DM(AEQ_SAVE_MODE1, I3) = MODE1;
    DM(AEQ_SAVE_S0, I3) = S0;
    DM(AEQ_SAVE_S0 + 1, I3) = S1;
    DM(AEQ_SAVE_S0 + 2, I3) = S2;
    DM(AEQ_SAVE_S0 + 3, I3) = S3;
    DM(AEQ_SAVE_S0 + 4, I3) = S4;
    DM(AEQ_SAVE_S0 + 5, I3) = S5;
    DM(AEQ_SAVE_S0 + 6, I3) = S6;
    DM(AEQ_SAVE_S0 + 7, I3) = S7;
    DM(AEQ_SAVE_S0 + 8, I3) = S8;
    DM(AEQ_SAVE_S0 + 9, I3) = S9;
    DM(AEQ_SAVE_S0 + 10, I3) = S10;
    DM(AEQ_SAVE_S0 + 11, I3) = S11;
    DM(AEQ_SAVE_S0 + 12, I3) = S12;
    DM(AEQ_SAVE_S0 + 13, I3) = S13;
    DM(AEQ_SAVE_S0 + 14, I3) = S14;
    DM(AEQ_SAVE_S0 + 15, I3) = S15;

    R0 = I3;
    R1 = AEQ_SIMD_START_B + 4;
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

    R0 = DM(AUTOEQ_PROF_WORD, I1);
    R1 = R0 AND R9;
    COMP(R1, R10);
    R1 = 0x40000000;                      // 2.0f (Flat/Bypass)
    IF GT R0 = PASS R1;                   // non-finite PROF -> 2.0f (Flat/Bypass)
    R1 = 0;
    F0 = MAX(F0, F1);
    R1 = 0x40e00000;                      // 7.0f
    F0 = MIN(F0, F1);
    R2 = FIX F0;                          // prof index 0..7 in R2
    R1 = 0;
    R2 = MAX(R2, R1);
    R1 = 7;
    R2 = MIN(R2, R1);

    R0 = DM(AUTOEQ_PRE_WORD, I1);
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

    R15 = DM(AUTOEQ_AMT_WORD, I1);
    R1 = R15 AND R9;
    COMP(R1, R10);
    R1 = 0x3f800000;                      // 1.0f
    IF GT R15 = PASS R1;                  // non-finite AMT -> 1.0f
    R1 = 0;
    F15 = MAX(F15, F1);
    R1 = 0x3f800000;                      // 1.0f
    F15 = MIN(F15, F1);                   // F15 = amt_target in [0.0f, 1.0f]

    // Profile table base + 204 * prof (204 = 128 + 64 + 8 + 4)
    R0 = _aeq_profiles;
    R5 = ASHIFT R2 BY 7;
    R6 = ASHIFT R2 BY 6;
    R5 = R5 + R6;
    R6 = ASHIFT R2 BY 3;
    R5 = R5 + R6;
    R6 = ASHIFT R2 BY 2;
    R5 = R5 + R6;
    R0 = R0 + R5;
    I4 = R0;
    R4 = DM(I4, M6);                      // profile preamp_lin, then the first section
    F3 = F3 * F4;                         // F3 = target_gain
    I1 = I4;


    // Reset the paired delay state on startup, a profile switch, or a non-finite block.
    R5 = DM(AEQ_INIT, I3);
    R6 = 0x41455132;                      // "AEQ2" marks the interleaved state layout
    COMP(R5, R6);
    IF NE JUMP _aeq_reset;
    R5 = DM(AEQ_PROF, I3);
    COMP(R2, R5);
    IF EQ JUMP _aeq_prof_ready;

_aeq_reset:
    R0 = I5;
    R1 = AEQ_DELAYS_B;
    R0 = R0 + R1;
    I4 = R0;
    R0 = 0;
    DM(AEQ_PROF, I3) = R2;
    DM(AEQ_INIT, I3) = R6;
    DM(AEQ_GAIN, I3) = R0;                // fade in from zero
    DM(AEQ_AMT, I3) = R15;                // start at the new amount on sample zero
    LCNTR = AUTOEQ_BANDS, DO _aeq_clear_band UNTIL LCE;
        DM(I4, M6) = R0;
        DM(I4, M6) = R0;
        DM(I4, M6) = R0;
_aeq_clear_band: DM(I4, M6) = R0;

_aeq_prof_ready:
    DM(AEQ_AMT_TARGET, I3) = R15;
    // Interleave the planar input. Keep the raw dry stream separate from the cascade.
    I4 = DM(AEQ_FXIN, I3);
    R0 = DM(DK_FX_IN_W_IN, I4);
    I0 = R0;
    R1 = 128;                            // DK_BLOCK float32 samples per channel
    R0 = R0 + R1;
    I4 = R0;
    I2 = I5;
    LCNTR = DK_BLOCK, DO _aeq_interleave UNTIL LCE;
        R0 = DM(I0, M6);
        R1 = DM(I4, M6);
        DM(I2, M6) = R0;
_aeq_interleave: DM(I2, M6) = R1;

    // Sanitize the dry pairs, applying the same PRE ramp to both wet lanes.
    R4 = DM(AEQ_GAIN, I3); S4 = R4;
    F7 = F3 - F4;
    R6 = 0x3d000000;                      // 1 / DK_BLOCK
    F7 = F7 * F6; S7 = R7;
    DM(AEQ_GAIN, I3) = R3;
    I0 = I5;
    R0 = I5;
    R1 = AEQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    R3 = 0; S3 = R3;
    R9 = 0x7fffffff; S9 = R9;
    R10 = 0x7f7fffff; S10 = R10;
    R11 = 0; S11 = R11;

    BIT SET MODE1 0x200000;
    NOP;
    LCNTR = DK_BLOCK, DO _aeq_gain_end UNTIL LCE;
        R0 = DM(0, I0);
        R1 = R0 AND R9;
        R11 = MAX(R11, R1);
        COMP(R1, R10);
        IF GT R0 = PASS R3;
        F0 = F0 * F4, DM(I0, M2) = R0;
        F4 = F4 + F7;
_aeq_gain_end: DM(I4, M2) = F0;
    BIT CLR MODE1 0x200000;
    NOP;
    R0 = S11;
    R11 = MAX(R11, R0);
    DM(AEQ_INPUT_MAG, I3) = R11;

    R2 = DM(AEQ_PROF, I3);
    R0 = AUTOEQ_FLAT_PROF;
    COMP(R2, R0);
    IF EQ JUMP _aeq_output;

    // Each section runs in place on the interleaved wet block (PRM, SIMD mode).
    // Five multiplies per pair, with the next pair primed across loop iterations.
    // Keep the SDK biquad float32 evaluation order, including both feedback subtracts.
    R0 = I5;
    R1 = AEQ_DELAYS_B;
    R0 = R0 + R1;
    I2 = R0;
    R3 = AUTOEQ_BANDS;
_aeq_band:
    F5 = DM(I1, M6); S5 = R5;             // b0
    F6 = DM(I1, M6); S6 = R6;             // b1
    F7 = DM(I1, M6); S7 = R7;             // b2
    F1 = DM(I1, M6); S1 = R1;             // a1
    F2 = DM(I1, M6); S2 = R2;             // a2
    R0 = I5;
    R4 = AEQ_WET_B;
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
    LCNTR = DK_BLOCK - 2, DO _aeq_pair_end UNTIL LCE;
        F9 = F0 * F5, F4 = F9 + F15;                     // y and next b0*x
        F13 = F0 * F6, F8 = F8 + F13, DM(I0, M2) = F4;   // s2 + b1*x, next b1*x
        F14 = F1 * F4;                                   // a1*y
        F14 = F2 * F4, F15 = F8 - F14;                   // a2*y and s1 update
_aeq_pair_end: F10 = F0 * F7, F8 = F10 - F14, F0 = DM(I4, M2); // s2 update, next b2*x, load x[n+2]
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
    IF NE JUMP _aeq_band;

_aeq_output:
    I1 = DM(AEQ_PARAMS, I3);
    R9 = 0x7fffffff; S9 = R9;
    R10 = 0x7f7fffff; S10 = R10;
    R12 = 0x3f800000; S12 = R12;          // 1.0f
    R11 = DM(AEQ_INPUT_MAG, I3); S11 = R11;
    R3 = 0; S3 = R3;
    R14 = DM(AEQ_CLIP_CNT, I3); S14 = R3;

    R5 = DM(AEQ_AMT, I3); S5 = R5;
    R0 = DM(AEQ_AMT_TARGET, I3);
    DM(AEQ_AMT, I3) = R0;
    F6 = F0 - F5;
    R1 = 0x3d000000;                      // 1 / DK_BLOCK
    F6 = F6 * F1; S6 = R6;

    I0 = I5;
    R0 = I5;
    R1 = AEQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    I2 = R0;

    R7 = DM(AUTOEQ_LIMIT_WORD, I1);
    R1 = R7 AND R9;
    COMP(R1, R10);
    IF GT R7 = PASS R12;                  // non-finite LIM enables the soft knee
    R1 = 0x3f000000;                      // LIM >= 0.5
    COMP(F7, F1);
    IF LT JUMP _aeq_hard_limit;

    R13 = 0x3f666666; S13 = R13;          // knee starts at 0.90
    R15 = 0x3e4ac083; S15 = R15;          // knee width w = 0.198
    R7 = 0x40219dbd; S7 = R7;             // 1 / (2*w)
    R4 = 0x3f7fbe77; S4 = R4;             // ceiling 0.999
    BIT SET MODE1 0x200000;
    NOP;
    LCNTR = DK_BLOCK, DO _aeq_soft_end UNTIL LCE;
        AEQ_BLEND;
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
_aeq_soft_end: DM(I2, M2) = F0;
    JUMP _aeq_deinterleave;

_aeq_hard_limit:
    R13 = 0x40fccccd; S13 = R13;          // safety clamp at 7.9 when LIM is off
    BIT SET MODE1 0x200000;
    NOP;
    LCNTR = DK_BLOCK, DO _aeq_hard_end UNTIL LCE;
        AEQ_BLEND;
        F8 = ABS F0;
        COMP(F8, F13);
        IF GT R14 = R14 + 1;
        F0 = CLIP F0 BY F13;
_aeq_hard_end: DM(I2, M2) = F0;

_aeq_deinterleave:
    BIT CLR MODE1 0x200000;
    NOP;
    R0 = S14;
    R14 = R14 + R0;
    DM(AEQ_CLIP_CNT, I3) = R14;
    R0 = S11;
    R11 = MAX(R11, R0);
    COMP(R11, R10);
    IF GT DM(AEQ_INIT, I3) = R3;

    I1 = DM(AEQ_FXIN, I3);
    R0 = I5;
    R1 = AEQ_WET_B;
    R0 = R0 + R1;
    I4 = R0;
    R0 = DM(DK_FX_IN_W_OUT, I1);
    I0 = R0;
    R1 = 128;
    R0 = R0 + R1;
    I1 = R0;
    LCNTR = DK_BLOCK, DO _aeq_deinterleave_end UNTIL LCE;
        R0 = DM(I4, M6);
        R1 = DM(I4, M6);
        DM(I0, M6) = R0;
_aeq_deinterleave_end: DM(I1, M6) = R1;

    S0 = DM(AEQ_SAVE_S0, I3);
    S1 = DM(AEQ_SAVE_S0 + 1, I3);
    S2 = DM(AEQ_SAVE_S0 + 2, I3);
    S3 = DM(AEQ_SAVE_S0 + 3, I3);
    S4 = DM(AEQ_SAVE_S0 + 4, I3);
    S5 = DM(AEQ_SAVE_S0 + 5, I3);
    S6 = DM(AEQ_SAVE_S0 + 6, I3);
    S7 = DM(AEQ_SAVE_S0 + 7, I3);
    S8 = DM(AEQ_SAVE_S0 + 8, I3);
    S9 = DM(AEQ_SAVE_S0 + 9, I3);
    S10 = DM(AEQ_SAVE_S0 + 10, I3);
    S11 = DM(AEQ_SAVE_S0 + 11, I3);
    S12 = DM(AEQ_SAVE_S0 + 12, I3);
    S13 = DM(AEQ_SAVE_S0 + 13, I3);
    S14 = DM(AEQ_SAVE_S0 + 14, I3);
    S15 = DM(AEQ_SAVE_S0 + 15, I3);
    MODE1 = DM(AEQ_SAVE_MODE1, I3);
    NOP;
    I13 = DM(AEQ_RET, I3);
    R0 = DK_FX_OK;
    NOP;
    NOP;
    NOP;
    JUMP (M13, I13);

.SECTION/DM seg_dmda;
// dk_fx_desc: magic, contract, n_params, state_bytes, max_call_depth, stack_bytes.
.GLOBAL _autoeq_desc;
.VAR _autoeq_desc = DK_FX_MAGIC;
.VAR _autoeq_desc1 = DK_FX_V1;
.VAR _autoeq_desc2 = AUTOEQ_KNOBS;
.VAR _autoeq_desc3 = AEQ_STATE_BYTES;
.VAR _autoeq_desc4 = 0;
.VAR _autoeq_desc5 = 0;
