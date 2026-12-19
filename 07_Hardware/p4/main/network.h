#pragma once
#include <stdbool.h>
#include "commands.h"
void network_init(void);
bool network_submit(const command_t *cfg);
uint32_t station_ip(void);
bool network_busy(void);
bool network_saved(void);
bool setup_client(int sock);
