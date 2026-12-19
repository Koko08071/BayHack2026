package com.bayhack.matter.live;

import java.util.regex.Pattern;

/** Match a final Mandarin request, never partial guesses or an alternate hypothesis. */
final class FinaleIntent {
    private static final Pattern NEGATIVE = Pattern.compile(
        "不|别|没|勿|无需|取消|关掉|关闭|停止|暂停|算了|先等|等等|暂缓|跳过|以后|等会|稍后|下次|待会|拒绝");
    private static final Pattern DISCUSSION = Pattern.compile(
        "怎么|如何|为什么|听到|识别|如果|假如|比如|示例|口令|要说|说了|教我|试麦|是否|失败|已经|自动播放|功能|下载|保存|删除|发送|分享|教程|教学|拆解|拆卸|步骤");
    private static final String INTRO = "(?:嗯|啊|好|好的|好了|拼好了|装好了|完成了|现在|那|我|想|要|需要|请|请你|麻烦|你|能|可以|能否|帮忙|帮我|给我|为我|让我|给大家|再|就|也|快|直接|马上|开始|这个|小助手)*";
    private static final String ACTION = "(?:生成|制作|做|来|播放|播|放|展示|显示|看一下|看看|看下|看一看|看|打开|欣赏|整|渲染|合成|给我|想要|要)";
    private static final String COUNT = "(?:出|一份|一下|下|一个|一段|一条|1段|1个|个|段|条|一遍|这个|这段|刚才|刚刚|这次|我的|我们|我|拼好|装好|拼完|的)*";
    private static final String QUALIFIER = "(?:结算|结尾|收尾|成品|拼搭|拼装|组装|成果|完工|完成|庆祝|通关|最终|手柄|飞机|展示|的|小|短|三维|3D)*";
    private static final String VIDEO = "(?:视频|影片|动画|短片|片子|片尾|动效)";
    private static final String END = "(?:吧|啊|啦|呀|呢|哦|谢谢|好吗|好么|可以吗|行吗|看看|给我看|给我看看)*";
    private static final Pattern REQUEST = Pattern.compile(
        INTRO + "(?:" + ACTION + COUNT + QUALIFIER + "(?:" + VIDEO + "|结算|成品展示)|" +
        "(?:把|将)?" + COUNT + QUALIFIER + VIDEO + "(?:帮我|给我)?(?:播放|播|放|生成|展示|给我看看)(?:一下|出来|一遍|给我看)?)" + END, Pattern.CASE_INSENSITIVE);
    static boolean matches(String result, String kit) {
        if(result==null || result.length()>100)return false;
        String text=result.replaceAll("[\\s\\p{P}\\p{Z}]+","")
            .replace("能不能","能").replace("可不可以","可以").replace("能否","能");
        if(text.isEmpty() || text.length()>44 || NEGATIVE.matcher(text).find() || DISCUSSION.matcher(text).find())return false;
        if(("plane".equals(kit)&&text.contains("手柄"))||("19507D".equals(kit)&&text.contains("飞机")))return false;
        if(text.endsWith("吗")&&(text.contains("可以")||text.contains("能")))text=text.substring(0,text.length()-1);
        return REQUEST.matcher(text).matches();
    }
}
