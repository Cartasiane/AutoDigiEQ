// tak/autoeq: shared constants for src/module.c and src/dsp/autoeq.s.
// Only // comments on their own line and decimal #defines (SHARC+ assembler upper-cases macro text).

// Parameter word indices
#define AUTOEQ_PROF_WORD 0
#define AUTOEQ_PRE_WORD 1
#define AUTOEQ_AMT_WORD 2
#define AUTOEQ_LIMIT_WORD 3
#define AUTOEQ_KNOBS 4

// Profile table constants
#define AUTOEQ_BANDS 10
#define AUTOEQ_PROFILES 8
#define AUTOEQ_FLAT_PROF 2
#define AUTOEQ_PROF_WORDS 51
#define AUTOEQ_PROF_BYTES 204

// State header, in 32-bit words. One padding word allows alignment of the stereo buffers.
#define AEQ_INIT 0
#define AEQ_PROF 1
#define AEQ_GAIN 2
#define AEQ_RET 3
#define AEQ_FXIN 4
#define AEQ_PARAMS 5
#define AEQ_CLIP_CNT 6
#define AEQ_INPUT_MAG 7
#define AEQ_AMT 8
#define AEQ_AMT_TARGET 9
#define AEQ_SAVE_MODE1 10
#define AEQ_SAVE_S0 11

// Aligned state payload: 64 dry words, 64 wet words, 40 delay words (s1L/s1R/s2L/s2R per band).
#define AEQ_SIMD_START_B 108
#define AEQ_WET_B 256
#define AEQ_DELAYS_B 512
#define AEQ_STATE_BYTES 784
