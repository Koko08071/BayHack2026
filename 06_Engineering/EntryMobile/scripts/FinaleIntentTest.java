package com.bayhack.matter.live;

public class FinaleIntentTest {
    public static void main(String[] args){
        String[] yes={"帮我生成一段结算视频","请帮我做个成品动画。","播放结算视频","可以给我看一下成品视频吗？",
            "想看看结算动画","给我来个结算短片","给我看看视频","来一段视频吧","生成一个结算动画","你能不能帮我生成一段结算视频",
            "给我放一下结算视频","帮我把结算视频放一下","我想看刚刚拼好的成品视频","播放成品展示","我想要一段结算视频","把结算动画播放一下","放个视频","帮我生成结算视频吧"};
        String[] no={null,"","  ","别放结算视频","我不想看视频","不用生成结算视频","不要给我放","等一下再播放视频",
            "刚才的结算视频很漂亮","播放结算视频这个功能怎么用","视频","结算动画","这个视频如何生成","有没有视频","拍个照片","你在播放视频吗","今天天气怎么样",
            "怎么生成一段结算视频","给我放个电影","请播放教学视频","播放音乐","下一步","我拼完了","播放结算视频，算了","取消生成视频","说帮我生成结算视频会怎样"};
        int failures=0;
        for(String kit:new String[]{"19507D","plane"}){
            for(String s:yes)if(!FinaleIntent.matches(s,kit)){System.out.println("miss "+s);failures++;}
            for(String s:no)if(FinaleIntent.matches(s,kit)){System.out.println("false trigger "+s);failures++;}
            if(FinaleIntent.matches("播放飞机结算视频",kit)!=kit.equals("plane"))failures++;
            if(FinaleIntent.matches("播放手柄结算视频",kit)!=kit.equals("19507D"))failures++;
        }
        if(failures!=0)throw new AssertionError(failures);
        System.out.println("Passed "+(yes.length+no.length+2)*2+" command cases.");
    }
}
