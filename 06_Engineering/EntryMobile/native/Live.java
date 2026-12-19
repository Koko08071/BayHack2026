package com.bayhack.matter.live;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.JSONObject;

/** The renderer is the real server page, including its GLB, WS and revision ACK.
 * Polling is only for the Android controls and transport recovery. */
public final class Live extends Activity {
    static final String USB="http://127.0.0.1:18081";
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    final Handler ui=new Handler(Looper.getMainLooper());
    WebView stage;
    FinaleVoice voice;
    FrameLayout layout;
    LinearLayout bar;
    TextView message;
    Button view,retry;
    SharedPreferences prefs;
    String requested,current,endpoint="";
    boolean mirrored,selected,active,needsPage=true,busy;
    int misses;
    final Runnable hide=()->{if(selected&&misses==0) bar.setVisibility(View.GONE);};
    final Runnable poll=()->sync(false);

    int dp(int px){return Math.round(px*getResources().getDisplayMetrics().density);}
    Button action(String label,View.OnClickListener fn){
        Button b=new Button(this);
        b.setTextColor(0xff9ff7e1);b.setBackgroundColor(Color.TRANSPARENT);b.setText(label);
        b.setTextSize(14);b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(12),0,dp(12),0);
        b.setOnClickListener(fn);bar.addView(b);return b;
    }
    void showBar(){
        bar.setVisibility(View.VISIBLE);
        ui.removeCallbacks(hide);ui.postDelayed(hide,3600);
    }
    void fullscreen(){
        getWindow().getDecorView().setSystemUiVisibility(5894);
    }
    @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)fullscreen();}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        prefs=getSharedPreferences("station",0);
        requested=getIntent().getStringExtra("model");
        if(!"19507D".equals(requested)&&!"plane".equals(requested)){finish();return;}
        selected=b!=null&&b.getBoolean("selected");
        mirrored=prefs.getBoolean("mirror",true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        fullscreen();
        layout=new FrameLayout(this);layout.setBackgroundColor(Color.BLACK);
        setContentView(layout);
        bar=new LinearLayout(this);bar.setBackgroundColor(0xeb102421);bar.setGravity(Gravity.CENTER_VERTICAL);
        layout.addView(bar,new FrameLayout.LayoutParams(-1,dp(60),Gravity.TOP));
        action("‹  图纸",v->finish());
        message=new TextView(this);message.setTextSize(14);message.setTextColor(Color.WHITE);
        message.setText("正在连接拼搭台…");message.setMaxLines(2);
        bar.addView(message,new LinearLayout.LayoutParams(0,-2,1));
        retry=action("重试",v->{if(!busy)sync(!selected);});
        retry.setVisibility(View.GONE);
        view=action("",v->{
            mirrored=!mirrored;prefs.edit().putBoolean("mirror",mirrored).apply();
            if(current!=null)load();showBar();
        });
        view.setVisibility(View.GONE);
        makeStage();
        voice=new FinaleVoice(this);
    }
    void makeStage(){
        stage=Main.browser(this);
        stage.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                Uri uri=req.getUrl();
                return !(uri.toString().startsWith(endpoint+"/display/")&&req.isForMainFrame());
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
                if(req.isForMainFrame() && active && v==stage){needsPage=true;problem("模型加载中断，正在重连");}
            }
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                layout.removeView(v);v.destroy();
                if(v==stage && !isFinishing()){makeStage();needsPage=true;problem("正在恢复动画");}
                return true;
            }
        });
        stage.setOnTouchListener((v,event)->{if(event.getAction()==MotionEvent.ACTION_DOWN)showBar();return false;});
        layout.addView(stage,0,new FrameLayout.LayoutParams(-1,-1));
    }
    void load(){
        voice.stop();
        needsPage=false;
        view.setText(mirrored?"切至直视":"45° 镜像");
        stage.loadUrl(endpoint+"/display/"+current+"?clean=1&relay=1"+(mirrored?"&holo=y":""));
    }
    void problem(String text){
        voice.stop();
        misses++;
        message.setText(text);retry.setVisibility(View.VISIBLE);showBar();
    }
    static class Denied extends IOException { Denied(String msg){super(msg);} }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code==FinaleVoice.MIC&&voice!=null)voice.permission(results.length!=0&&results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED);
    }
    void postJson(HttpURLConnection c,String base,byte[] payload) throws IOException {
        c.setRequestMethod("POST");c.setDoOutput(true);
        c.setRequestProperty("Content-Type","application/json");
        if(USB.equals(base))c.setRequestProperty("X-Matter","1");
        else c.setRequestProperty("X-Matter-Key",prefs.getString("key",""));
        c.setFixedLengthStreamingMode(payload.length);
        try(OutputStream out=c.getOutputStream()){out.write(payload);}
    }
    // Send only the selected kit and completion ID, never a transcript or audio.
    void triggerFinale(String model,String id){
        if(!active||!model.equals(current))return;
        final String base=endpoint;
        worker.execute(()->{
            HttpURLConnection c=null;
            try{
                c=(HttpURLConnection)new URL(base+"/api/finale").openConnection();
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(1600);c.setReadTimeout(2500);
                postJson(c,base,new JSONObject().put("modelId",model).put("finaleId",id).toString().getBytes(StandardCharsets.UTF_8));
                if(c.getResponseCode()==204)return;
            }catch(Exception ignored){
                // A dropped or stale intent must not follow the user to another model.
            }finally{if(c!=null)c.disconnect();}
            ui.post(()->{if(!isDestroyed()){voice.sendFailed(id);if(active)sync(false);}});
        });
    }
    JSONObject request(String base,boolean select) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(base+"/api/model").openConnection();
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setConnectTimeout(1400);c.setReadTimeout(2500);
        try {
            if(select)postJson(c,base,new JSONObject().put("modelId",requested).put("start",true).toString().getBytes(StandardCharsets.UTF_8));
            int status=c.getResponseCode();
            if(status==403)throw new Denied("请返回图纸，在连接设置中填写电脑选模密钥");
            if(status==409)throw new Denied("电脑正在回放，请先结束回放");
            if(status!=200)throw new IOException("HTTP "+status);
            ByteArrayOutputStream data=new ByteArrayOutputStream();
            try(InputStream in=c.getInputStream()){
                int n;byte[] chunk=new byte[1024];
                while((n=in.read(chunk))!=-1){if(data.size()+n>16384)throw new IOException();data.write(chunk,0,n);}
            }
            JSONObject state=new JSONObject(data.toString("UTF-8"));
            String id=state.getString("modelId");
            if(!"19507D".equals(id)&&!"plane".equals(id))throw new IOException();
            if(select&&!id.equals(requested))throw new Denied("模型已切换，请重新选择");
            return state;
        } finally {c.disconnect();}
    }
    void sync(boolean select){
        if(!active||busy)return;
        ui.removeCallbacks(poll);busy=true;
        String preferred=endpoint;
        worker.execute(()->{
            String lan="http://"+prefs.getString("address",Main.SERVER);
            String first=preferred.isEmpty()?USB:preferred;
            String second=first.equals(USB)?lan:USB;
            String error="连接中断，请检查 USB 或局域网";
            boolean denied=false;
            for(String base:new String[]{first,second}){
                if ("http://".equals(base)) continue;
                try {
                    JSONObject d=request(base,select);
                    ui.post(()->{
                        busy=false;if(isFinishing()||isDestroyed())return;
                        if(select)selected=true;
                        if(!active)return;
                        String id=d.optString("modelId");
                        boolean changed=!base.equals(endpoint)||!id.equals(current)||needsPage||misses>0;
                        endpoint=base;current=id;misses=0;
                        String title="plane".equals(id)?"黄翼飞机":"手柄";
                        int n=d.optInt("step"),total=d.optInt("totalSteps");
                        String phase=d.optString("phase");
                        String step=phase.equals("load")?"分框中":n>total?"完成":n<=0?"待开始":n+" / "+total;
                        String hint=(!d.optBoolean("camera") && !phase.equals("done"))?"请在电脑端开启相机":d.optString("message");
                        message.setText((base.equals(USB)?"USB":"局域网")+"  ·  "+title+"  "+step+"\n"+hint);
                        retry.setVisibility(View.GONE);view.setVisibility(View.VISIBLE);
                        if(changed){load();showBar();}
                        voice.sync(d);
                        ui.postDelayed(poll,1600);
                    });
                    return;
                } catch(Denied e){error=e.getMessage();denied=true;break;}
                catch(Exception unavailable){if(Thread.currentThread().isInterrupted())return;}
            }
            final String reason=error;
            final boolean stop=denied;
            ui.post(()->{
                busy=false;if(!active)return;
                problem(reason);
                if(selected&&!stop)ui.postDelayed(poll,Math.min(8000,1600*misses));
            });
        });
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putBoolean("selected",selected);}
    @Override protected void onResume(){
        super.onResume();if(stage==null)return;
        active=true;stage.onResume();sync(!selected);
    }
    @Override protected void onPause(){
        active=false;if(voice!=null)voice.stop();ui.removeCallbacks(poll);ui.removeCallbacks(hide);if(stage!=null)stage.onPause();super.onPause();
    }
    @Override protected void onDestroy(){
        if(voice!=null)voice.stop();
        worker.shutdownNow();ui.removeCallbacksAndMessages(null);
        if(stage!=null){layout.removeView(stage);stage.destroy();}
        super.onDestroy();
    }
}
