#include <stdio.h>
#include <strings.h>
#include "esp_http_server.h"
#include "esp_log.h"
#include "lwip/sockets.h"
#include "lights.h"
#include "network.h"
#include "driver/uart.h"

extern const char page[] asm("_binary_index_html_start");

static esp_err_t reply(httpd_req_t *r, const char *status, const char *body) {
    httpd_resp_set_status(r,status);
    httpd_resp_set_type(r,"application/json; charset=utf-8");
    httpd_resp_set_hdr(r,"Cache-Control","no-store");
    return httpd_resp_sendstr(r,body);
}
static esp_err_t index_page(httpd_req_t *r) {
    httpd_resp_set_type(r,"text/html; charset=utf-8");
    httpd_resp_set_hdr(r,"Cache-Control","no-store");
    httpd_resp_set_hdr(r,"X-Frame-Options","DENY");
    httpd_resp_set_hdr(r,"Content-Security-Policy","default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    return httpd_resp_sendstr(r,page);
}
static esp_err_t state(httpd_req_t *r) {
    char address[16]="",body[384];
    uint32_t ip=station_ip();
    if (ip) inet_ntop(AF_INET,&ip,address,sizeof(address));
    const uint8_t *a=lights_rgb(0),*b=lights_rgb(1),*c=lights_rgb(2),*d=lights_rgb(3);
    snprintf(body,sizeof(body),
        "{\"ip\":\"%s\",\"setup\":%s,\"busy\":%s,\"saved\":%s,\"groups\":[[%u,%u,%u],[%u,%u,%u],[%u,%u,%u],[%u,%u,%u]]}",
        address,setup_client(httpd_req_to_sockfd(r))?"true":"false",network_busy()?"true":"false",
        network_saved()?"true":"false",a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2],d[0],d[1],d[2]);
    return reply(r,"200 OK",body);
}
static esp_err_t submit(httpd_req_t *r) {
    char type[64],body[513];
    if (httpd_req_get_hdr_value_str(r,"Content-Type",type,sizeof(type))!=ESP_OK ||
        (strcasecmp(type,"application/json") && strncasecmp(type,"application/json;",17)))
        return reply(r,"415 Unsupported Media Type","{\"error\":\"json\"}");
    if (!r->content_len || r->content_len>512)
        return reply(r,"400 Bad Request","{\"error\":\"length\"}");
    size_t n=0;
    while (n<r->content_len) {
        int got=httpd_req_recv(r,body+n,r->content_len-n);
        if (got<=0) return ESP_FAIL;
        n+=got;
    }
    body[n]=0;
    command_t cmd={0};
    command_kind_t kind=memchr(body,0,n)?INVALID_CMD:parse_command(body,&cmd);
    memset(body,0,sizeof(body));
    if (kind==WIFI_CMD) {
        if (!setup_client(httpd_req_to_sockfd(r)))
            return reply(r,"403 Forbidden","{\"error\":\"setup_only\"}");
        bool ok=network_submit(&cmd);
        memset(&cmd,0,sizeof(cmd));
        return ok ? reply(r,"202 Accepted","{\"ok\":true}") :
                    reply(r,"409 Conflict","{\"error\":\"busy\"}");
    }
    if (kind!=COLOR_CMD) return reply(r,"400 Bad Request","{\"error\":\"schema\"}");
    if (!station_ip()) return reply(r,"409 Conflict","{\"error\":\"wifi_first\"}");
    lights_apply(&cmd);
    return state(r);
}
// A physically connected Chrome client may provision Wi-Fi without leaving
// the PC's current network. Color commands are accepted only over HTTP.
static void serial_setup(void *arg) {
    char line[513];
    size_t n=0;
    bool overflow=false;
    for (;;) {
        uint8_t c;
        if (uart_read_bytes(UART_NUM_0,&c,1,pdMS_TO_TICKS(500))!=1) continue;
        if (c=='\r') continue;
        if (c!='\n') {
            if (n<sizeof(line)-1 && c) line[n++]=c;
            else overflow=true;
            continue;
        }
        line[n]=0;
        if (!overflow && !strcmp(line,"P4?")) {
            uint32_t ip=station_ip();
            char host[16]="";
            if (ip) inet_ntop(AF_INET,&ip,host,sizeof(host));
            printf("P4:%s:%s:%d\n",network_busy()?"busy":ip?"online":"idle",host,network_saved());
        } else if (n || overflow) {
            command_t cmd={0};
            if (!overflow && parse_command(line,&cmd)==WIFI_CMD)
                puts(network_submit(&cmd)?"P4:accepted":"P4:busy");
            else puts("P4:invalid");
            memset(&cmd,0,sizeof(cmd));
        }
        fflush(stdout);
        memset(line,0,sizeof(line));
        n=0;overflow=false;
    }
}
void app_main(void) {
    esp_log_level_set("wifi",ESP_LOG_WARN);
    lights_init();
    network_init();
    httpd_config_t cfg=HTTPD_DEFAULT_CONFIG();
    cfg.stack_size=8192;
    cfg.lru_purge_enable=true;
    cfg.recv_wait_timeout=4;
    httpd_handle_t server;
    ESP_ERROR_CHECK(httpd_start(&server,&cfg));
    const httpd_uri_t routes[]={
        {.uri="/",.method=HTTP_GET,.handler=index_page},
        {.uri="/api/state",.method=HTTP_GET,.handler=state},
        {.uri="/api",.method=HTTP_POST,.handler=submit}
    };
    for (unsigned i=0;i<3;i++) ESP_ERROR_CHECK(httpd_register_uri_handler(server,&routes[i]));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0,2048,0,0,NULL,0));
    ESP_ERROR_CHECK(xTaskCreate(serial_setup,"p4_setup",5120,NULL,3,NULL)==pdPASS ? ESP_OK:ESP_ERR_NO_MEM);
    ESP_LOGI("P4","HTTP ready, 4 groups x 2 x 10, level=16");
}
