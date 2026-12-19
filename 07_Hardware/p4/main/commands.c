#include "commands.h"
#include "cJSON.h"

static int integer(const cJSON *item, int lo, int hi) {
    return cJSON_IsNumber(item) && item->valuedouble == item->valueint &&
           item->valueint >= lo && item->valueint <= hi;
}

static int read_rgb(const cJSON *array, uint8_t rgb[3]) {
    if (!cJSON_IsArray(array) || cJSON_GetArraySize(array)!=3) return 0;
    for (int i=0;i<3;i++) {
        const cJSON *v=cJSON_GetArrayItem(array,i);
        if (!integer(v,0,255)) return 0;
        rgb[i]=(uint8_t)v->valueint;
    }
    return 1;
}

command_kind_t parse_command(const char *text, command_t *out) {
    memset(out, 0, sizeof(*out));
    if (!text || strlen(text)>512 || strstr(text,"\\u0000")) return INVALID_CMD;
    // Bound cJSON recursion even for malformed requests.
    int depth=0, quoted=0;
    for (const char *p=text; *p; ++p) {
        if (quoted && *p=='\\' && p[1]) { ++p; continue; }
        if (*p=='"') quoted=!quoted;
        if (quoted) continue;
        if ((*p=='{' || *p=='[') && ++depth>2) return INVALID_CMD;
        if ((*p=='}' || *p==']') && --depth<0) return INVALID_CMD;
    }
    cJSON *obj=cJSON_ParseWithOpts(text, NULL, 1);
    command_kind_t kind=INVALID_CMD;
    if (!cJSON_IsObject(obj)) goto done;
    cJSON *cmd=cJSON_GetObjectItemCaseSensitive(obj,"cmd");
    if (cmd) {
        cJSON *name=cJSON_GetObjectItemCaseSensitive(obj,"name");
        cJSON *pw=cJSON_GetObjectItemCaseSensitive(obj,"password");
        if (cJSON_GetArraySize(obj)!=3 || !cJSON_IsString(cmd) || strcmp(cmd->valuestring,"wifi") ||
            !cJSON_IsString(name) || !cJSON_IsString(pw)) goto done;
        size_t n=strlen(name->valuestring), k=strlen(pw->valuestring);
        if (!n || n>32 || (k && (k<8 || k>63))) goto done;
        memcpy(out->name,name->valuestring,n);
        memcpy(out->password,pw->valuestring,k);
        kind=WIFI_CMD;
    } else {
        cJSON *entry;
        cJSON_ArrayForEach(entry,obj) {
            const char *key=entry->string;
            if (!key || key[0]<'1' || key[0]>'4' || key[1]) goto done;
            unsigned g=key[0]-'1';
            if ((out->mask & (1u<<g)) || !read_rgb(entry,out->colors[g])) goto done;
            out->mask |= 1u<<g;
        }
        if (out->mask) kind=COLOR_CMD;
    }
done:
    cJSON_Delete(obj);
    return kind;
}

void apply_command(uint8_t groups[4][3], const command_t *cmd) {
    for (int g=0;g<4;g++)
        if (cmd->mask & (1u<<g)) memcpy(groups[g],cmd->colors[g],3);
}
