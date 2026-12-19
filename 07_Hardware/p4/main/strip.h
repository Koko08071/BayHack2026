#pragma once
#include <stdint.h>
#include <string.h>
#define LED_COUNT 10
#define LED_LEVEL 16
static const uint8_t pins[] = {4, 6, 15, 17, 1, 42, 40, 38};
#define OUTPUTS (sizeof(pins) / sizeof(pins[0]))
static inline void fill_frame(uint8_t *grb, const uint8_t rgb[3]) {
    const uint8_t pixel[3] = {(rgb[1]*LED_LEVEL+127)/255, (rgb[0]*LED_LEVEL+127)/255,
                              (rgb[2]*LED_LEVEL+127)/255};
    for (unsigned i=0; i<LED_COUNT; ++i) memcpy(grb+3*i,pixel,3);
}
