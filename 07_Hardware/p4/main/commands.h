#pragma once
#include <stdint.h>
#include <string.h>
typedef enum { INVALID_CMD, WIFI_CMD, COLOR_CMD } command_kind_t;
typedef struct { char name[33], password[65]; uint8_t mask, colors[4][3]; } command_t;
command_kind_t parse_command(const char *text, command_t *out);
void apply_command(uint8_t groups[4][3], const command_t *cmd);
