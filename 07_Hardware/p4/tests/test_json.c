#include <assert.h>
#include <stdio.h>
#include "../main/commands.h"

int main(void) {
    command_t cmd;
    assert(parse_command("{\"cmd\":\"wifi\",\"name\":\"A B\",\"password\":\"test-only\"}", &cmd) == WIFI_CMD);
    assert(!strcmp(cmd.name,"A B") && !strcmp(cmd.password,"test-only"));
    assert(parse_command("{\"cmd\":\"wifi\",\"name\":\"\",\"password\":\"test-only\"}", &cmd) == INVALID_CMD);
    assert(parse_command("{\"cmd\":\"wifi\",\"name\":\"net\",\"password\":\"bad\"}", &cmd) == INVALID_CMD);
    assert(parse_command("{\"cmd\":\"wifi\",\"name\":\"net\",\"password\":\"\"}", &cmd) == WIFI_CMD);
    const char *bad[] = {"{}", "null", "{\"id\":[0],\"color\":[1,2,3]}",
        "{\"id\":[1,5],\"color\":[1,2,3]}", "{\"id\":[],\"color\":[1,2,3]}",
        "{\"id\":[1,1],\"color\":[1,2,3]}", "{\"id\":[2],\"color\":[1,-1,3]}",
        "{\"id\":[1],\"color\":[0,0,256]}", "{\"id\":[2],\"color\":[0,0,0.5]}",
        "{\"id\":[1],\"color\":[0,1]}", "{\"id\":[1],\"color\":[0,1,2]}junk",
        "{\"id\":[1],\"id\":[2],\"color\":[0,1,2]}"};
    for (unsigned i=0;i<sizeof(bad)/sizeof(*bad);i++)
        assert(parse_command(bad[i],&cmd)==INVALID_CMD);
    uint8_t rgb[4][3] = {{0}};
    assert(parse_command("{\"id\":[1,2,3,4],\"color\":[20,30,40]}",&cmd)==INVALID_CMD);
    assert(parse_command("{\"1\":[255,0,0],\"2\":[0,255,0],\"3\":[0,0,255],\"4\":[255,96,12]}",&cmd)==COLOR_CMD);
    apply_command(rgb,&cmd);
    const uint8_t four[4][3]={{255,0,0},{0,255,0},{0,0,255},{255,96,12}};
    assert(!memcmp(rgb,four,sizeof(rgb)));
    assert(parse_command("{\"2\":[1,2,3],\"4\":[4,5,6]}",&cmd)==COLOR_CMD);
    apply_command(rgb,&cmd);
    const uint8_t partial[4][3]={{255,0,0},{1,2,3},{0,0,255},{4,5,6}};
    assert(!memcmp(rgb,partial,sizeof(rgb)));
    assert(parse_command("{\"1\":[1,2,3],\"2\":[0,256,0]}",&cmd)==INVALID_CMD);
    assert(parse_command("{\"5\":[1,2,3]}",&cmd)==INVALID_CMD);
    assert(parse_command("{\"1\":[1,2,3],\"1\":[4,5,6]}",&cmd)==INVALID_CMD);
    assert(parse_command("{\"1\":[1,2]}",&cmd)==INVALID_CMD);
    assert(parse_command("{\"4\":[0,0,0]}",&cmd)==COLOR_CMD);
    apply_command(rgb,&cmd);
    assert(!memcmp(rgb[3],"\0\0\0",3) && rgb[1][0]==1);
    puts("PASS: Wi-Fi, RGB map, partial update, off, legacy rejected");
    return 0;
}
