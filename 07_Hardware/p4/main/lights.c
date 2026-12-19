#include "driver/rmt_tx.h"
#include "driver/gpio.h"
#include "esp_rom_gpio.h"
#include "esp_rom_sys.h"
#include "soc/gpio_struct.h"
#include "soc/gpio_sig_map.h"
#include "esp_log.h"
#include "strip.h"
#include "lights.h"

static rmt_channel_handle_t tx[4];
static rmt_encoder_handle_t enc[4];
static uint8_t rgb[4][3];

static void refresh(uint8_t mask) {
    static uint8_t frames[4][3*LED_COUNT];
    const rmt_transmit_config_t send = {.flags.eot_level=0};
    for (int i=0;i<4;i++) if (mask & (1u<<i)) {
        fill_frame(frames[i],rgb[i]);
        ESP_ERROR_CHECK(rmt_transmit(tx[i],enc[i],frames[i],sizeof(frames[i]),&send));
    }
    for (int i=0;i<4;i++) if (mask & (1u<<i))
        ESP_ERROR_CHECK(rmt_tx_wait_all_done(tx[i],100));
    esp_rom_delay_us(350);
}

void lights_init(void) {
    unsigned used=0;
    const rmt_bytes_encoder_config_t bytes = {
        .bit0 = {.level0=1,.duration0=7,.level1=0,.duration1=18},
        .bit1 = {.level0=1,.duration0=16,.level1=0,.duration1=9},
        .flags.msb_first=1
    };
    for (int i=0;i<4;i++) {
        int a=pins[2*i], b=pins[2*i+1];
        const rmt_tx_channel_config_t channel = {
            .gpio_num=a, .clk_src=RMT_CLK_SRC_DEFAULT, .resolution_hz=20000000,
            .mem_block_symbols=48, .trans_queue_depth=1
        };
        ESP_ERROR_CHECK(rmt_new_tx_channel(&channel,&tx[i]));
        unsigned sig=GPIO.func_out_sel_cfg[a].func_sel;
        ESP_ERROR_CHECK(sig>=RMT_SIG_OUT0_IDX && sig<=RMT_SIG_OUT3_IDX ? ESP_OK:ESP_ERR_INVALID_STATE);
        unsigned flag=1u<<(sig-RMT_SIG_OUT0_IDX);
        ESP_ERROR_CHECK(!(used&flag) ? ESP_OK:ESP_ERR_INVALID_STATE);
        used |= flag;
        gpio_config_t cfg={.pin_bit_mask=1ULL<<b,.mode=GPIO_MODE_OUTPUT};
        ESP_ERROR_CHECK(gpio_config(&cfg));
        esp_rom_gpio_connect_out_signal(b,sig,false,false);
        ESP_ERROR_CHECK(GPIO.func_out_sel_cfg[b].func_sel==sig ? ESP_OK:ESP_ERR_INVALID_STATE);
        ESP_ERROR_CHECK(rmt_new_bytes_encoder(&bytes,&enc[i]));
        ESP_ERROR_CHECK(rmt_enable(tx[i]));
        ESP_LOGI("P4","group=%d pins=%d,%d RMT=%u",i+1,a,b,sig);
    }
    refresh(15);
}

void lights_apply(const command_t *cmd) {
    apply_command(rgb,cmd);
    refresh(cmd->mask);
}
const uint8_t *lights_rgb(int i) { return rgb[i]; }
