#include "network.h"
#include <stdatomic.h>
#include <stddef.h>
#include "driver/gpio.h"
#include "esp_wifi.h"
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_log.h"
#include "nvs_flash.h"
#include "lwip/sockets.h"
#include "setup_key.h"

_Static_assert(sizeof(AP_NAME)>1 && sizeof(AP_NAME)<=33, "AP_NAME must be 1-32 bytes");
static QueueHandle_t requests;
static _Atomic uint32_t ip;
static atomic_bool busy, saved;
static esp_netif_t *ap;
static nvs_handle_t store;

uint32_t station_ip(void) {return atomic_load(&ip);}
bool network_busy(void) {return atomic_load(&busy);}
bool network_saved(void) {return atomic_load(&saved);}

bool setup_client(int sock) {
    struct sockaddr_storage local={0};
    socklen_t len=sizeof(local);
    if (getsockname(sock,(struct sockaddr *)&local,&len)) return false;
    esp_netif_ip_info_t info;
    if (esp_netif_get_ip_info(ap,&info)!=ESP_OK || !info.ip.addr) return false;
    if (local.ss_family==AF_INET)
        return ((struct sockaddr_in *)&local)->sin_addr.s_addr==info.ip.addr;
    if (local.ss_family==AF_INET6)
        return !memcmp(&((struct sockaddr_in6 *)&local)->sin6_addr.s6_addr[12],&info.ip.addr,4);
    return false;
}

bool network_submit(const command_t *cfg) {
    if (atomic_exchange(&busy,true)) return false;
    if (xQueueSend(requests,cfg,0)==pdTRUE) return true;
    busy=false;
    return false;
}

static void event(void *ctx,esp_event_base_t base,int32_t id,void *data) {
    if (base==IP_EVENT && id==IP_EVENT_STA_GOT_IP) {
        const ip_event_got_ip_t *e=data;
        ip=e->ip_info.ip.addr;
        ESP_LOGI("P4","LAN http://" IPSTR "/",IP2STR(&e->ip_info.ip));
    } else if (base==WIFI_EVENT && id==WIFI_EVENT_STA_DISCONNECTED) {
        ip=0;
    }
}

static void join(const command_t *c) {
    wifi_config_t sta={0};
    memcpy(sta.sta.ssid,c->name,strlen(c->name));
    memcpy(sta.sta.password,c->password,strlen(c->password));
    sta.sta.threshold.authmode=c->password[0]?WIFI_AUTH_WPA2_PSK:WIFI_AUTH_OPEN;
    sta.sta.sae_pwe_h2e=WPA3_SAE_PWE_BOTH;
    if (esp_wifi_set_config(WIFI_IF_STA,&sta)==ESP_OK) esp_wifi_connect();
    memset(&sta,0,sizeof(sta));
}

// Only this task changes Wi-Fi mode or saves credentials. The HTTP task never
// blocks on association and a mistyped password cannot replace a saved one.
static void manage(void *arg) {
    command_t active={0}, next={0};
    size_t size=sizeof(active);
    // The first firmware stored the 98 credential bytes and 4 unused lighting bytes.
    const size_t credentials=offsetof(command_t,mask);
    bool have=nvs_get_blob(store,"wifi",&active,&size)==ESP_OK &&
              (size==credentials || size==credentials+4) && active.name[0] &&
              !active.name[32] && !active.password[64];
    bool ap_on=true, pending=false;
    int hold=0, window=1200, attempt=0;
    if (have) { busy=true; join(&active); }
    while (true) {
        if (xQueueReceive(requests,&next,pdMS_TO_TICKS(100))==pdTRUE) {
            esp_wifi_disconnect();
            ip=0; saved=false;
            vTaskDelay(pdMS_TO_TICKS(250));
            pending=true; attempt=0; window=1200;
            join(&next);
        }
        if (gpio_get_level(GPIO_NUM_0)) hold=0;
        else if (hold<31) hold++;
        if (hold==30 || (!station_ip() && !ap_on && attempt>=150)) {
            if (!ap_on) {
                ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_APSTA));
                ap_on=true;
            }
            window=1200;
        }
        if (station_ip()) {
            if (pending) {
                active=next;
                memset(&next,0,sizeof(next));
                have=true;
                saved=nvs_set_blob(store,"wifi",&active,credentials)==ESP_OK && nvs_commit(store)==ESP_OK;
                pending=false;
            } else if (busy && have) saved=true;
            busy=false;
            attempt=0;
            if (ap_on && --window<=0 && esp_wifi_set_mode(WIFI_MODE_STA)==ESP_OK)
                ap_on=false;
        } else if (have || pending) {
            window=1200;
            ++attempt;
            if (attempt%60==0) esp_wifi_connect();
            if (attempt>=240) {
                if (pending) {
                    esp_wifi_disconnect();
                    memset(&next,0,sizeof(next));
                    pending=false;
                    if (have) join(&active);
                }
                busy=false;
                attempt=0;
            }
        }
    }
}

void network_init(void) {
    ESP_ERROR_CHECK(nvs_flash_init());
    ESP_ERROR_CHECK(nvs_open("p4lights",NVS_READWRITE,&store));
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    ap=esp_netif_create_default_wifi_ap();
    esp_netif_create_default_wifi_sta();
    wifi_init_config_t init=WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT,IP_EVENT_STA_GOT_IP,event,NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT,WIFI_EVENT_STA_DISCONNECTED,event,NULL));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_APSTA));
    wifi_config_t config={.ap={.ssid=AP_NAME,.password=SETUP_KEY,.channel=1,
                               .authmode=WIFI_AUTH_WPA2_PSK,.max_connection=3}};
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP,&config));
    ESP_ERROR_CHECK(esp_wifi_start());
    gpio_config_t boot={.pin_bit_mask=1,.mode=GPIO_MODE_INPUT,.pull_up_en=GPIO_PULLUP_ENABLE};
    ESP_ERROR_CHECK(gpio_config(&boot));
    requests=xQueueCreate(1,sizeof(command_t));
    ESP_ERROR_CHECK(requests && xTaskCreate(manage,"p4_net",5120,NULL,4,NULL)==pdPASS ? ESP_OK:ESP_ERR_NO_MEM);
    esp_netif_ip_info_t info;
    if (esp_netif_get_ip_info(ap,&info)==ESP_OK)
        ESP_LOGI("P4","setup http://" IPSTR "/",IP2STR(&info.ip));
}
