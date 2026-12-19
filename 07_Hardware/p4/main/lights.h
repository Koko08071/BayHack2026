#pragma once
#include "commands.h"
void lights_init(void);
void lights_apply(const command_t *cmd);
const uint8_t *lights_rgb(int i);
