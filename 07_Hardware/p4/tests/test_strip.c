#include <assert.h>
#include <stdio.h>
#include "../main/strip.h"
int main(void) {
    const uint8_t expected[8]={4,6,15,17,1,42,40,38};
    assert(OUTPUTS==8 && !memcmp(pins,expected,8));
    uint8_t frame[31]={0};
    frame[30]=99;
    const uint8_t rgb[]={255,0,128};
    fill_frame(frame,rgb);
    for (int i=0; i<10; i++) assert(!memcmp(frame+i*3,"\x00\x10\x08",3));
    assert(frame[30]==99);
    const uint8_t off[]={0,0,0};
    fill_frame(frame,off);
    for (int i=0;i<30;i++) assert(frame[i]==0);
    puts("PASS: 4 pairs, GRB x 10, brightness limit, off");
    return 0;
}
