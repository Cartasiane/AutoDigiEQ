// tak/autodigieq: shared constants for src/module.c and src/dsp/autodigieq.s.
// Only // comments on their own line and decimal #defines (SHARC+ assembler upper-cases macro text).

// Parameter word indices
#define AUTODIGIEQ_PROF_WORD 0
#define AUTODIGIEQ_PRE_WORD 1
#define AUTODIGIEQ_AMT_WORD 2
#define AUTODIGIEQ_LIMIT_WORD 3
#define AUTODIGIEQ_KNOBS 4

// Profile table constants
#define AUTODIGIEQ_BANDS 13
#define AUTODIGIEQ_PROFILES 2
#define AUTODIGIEQ_FLAT_PROF 0
#define AUTODIGIEQ_PROF_WORDS 66
#define AUTODIGIEQ_PROF_BYTES 264

// State header, in 32-bit words. One padding word allows alignment of the stereo buffers.
#define ADQ_INIT 0
#define ADQ_PROF 1
#define ADQ_GAIN 2
#define ADQ_RET 3
#define ADQ_FXIN 4
#define ADQ_PARAMS 5
#define ADQ_CLIP_CNT 6
#define ADQ_INPUT_MAG 7
#define ADQ_AMT 8
#define ADQ_AMT_TARGET 9
#define ADQ_SAVE_MODE1 10
#define ADQ_SAVE_S0 11

// Aligned state payload: 64 dry words, 64 wet words, 52 delay words (s1L/s1R/s2L/s2R per band).
#define ADQ_SIMD_START_B 108
#define ADQ_WET_B 256
#define ADQ_DELAYS_B 512
#define ADQ_STATE_BYTES 832
