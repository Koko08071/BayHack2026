package com.bayhack.matter.live;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.util.ArrayList;
import org.json.JSONObject;

/** Only the foreground presentation activity owns a voice session. */
final class FinaleVoice {
    static final int MIC=714;
    private final Live host;
    private final TextView badge;
    private SpeechRecognizer recognizer;
    private String id="", kit="", pausedId="", sentId="";
    private int generation, failures, fastEnds;
    private boolean asking,scheduled;
    private long started;
    private final Runnable retry=()->{scheduled=false;listen();};
    private final Runnable timeout=()->fail("识别超时");
    private final Runnable check=this::checkPage;

    FinaleVoice(Live host){
        this.host=host;
        badge=new TextView(host);
        badge.setTextColor(0xffd8fff1);
        badge.setTextSize(13);
        badge.setGravity(Gravity.CENTER);
        badge.setPadding(host.dp(14),host.dp(9),host.dp(14),host.dp(9));
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(0xed0a2626);bg.setCornerRadius(host.dp(20));
        badge.setBackground(bg);
        badge.setVisibility(View.GONE);
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
        p.bottomMargin=host.dp(14);
        host.layout.addView(badge,p);
        badge.setOnClickListener(v->{
            if(!valid())return;
            if(pausedId.equals(id)){
                pausedId="";failures=fastEnds=0;
                checkPage();
            }else fail("语音已暂停");
        });
    }
    private boolean valid(){
        return !id.isEmpty() && host.active && host.selected && !host.isFinishing()
            && !host.isDestroyed() && kit.equals(host.current) && !host.needsPage && !sentId.equals(id);
    }
    private void status(String text){
        badge.setScaleY(host.mirrored?-1:1);
        badge.setText(text);
        badge.setVisibility(View.VISIBLE);
    }
    private void release(){
        scheduled=false;host.ui.removeCallbacks(retry);
        host.ui.removeCallbacks(timeout);
        SpeechRecognizer old=recognizer; recognizer=null;
        if(old!=null){old.cancel();old.destroy();}
    }
    void stop(){
        generation++;
        id="";kit="";
        host.ui.removeCallbacks(check);
        release();
        badge.setVisibility(View.GONE);
    }
    private void fail(String text){
        release();
        if(!valid())return;
        pausedId=id;
        status(text+"  ·  点按重试");
    }
    void sync(JSONObject data){
        String key=data.optString("finaleId","");
        if(key.isEmpty() || data.optBoolean("finalePlayed") || data.optInt("step")<=data.optInt("totalSteps") ||
           key.equals(sentId) || !host.active || !host.selected){
            if(!id.isEmpty())stop();
            return;
        }
        if(id.equals(key)&&kit.equals(host.current))return;
        stop();
        id=key;kit=host.current;failures=fastEnds=0;
        checkPage();
    }
    // Check the visible GLB viewport in addition to the server's completion ID.
    private void checkPage(){
        host.ui.removeCallbacks(check);
        if(!valid())return;
        final int ticket=generation;
        host.stage.evaluateJavascript(
            "(()=>{const v=document.querySelector('[data-finale-ready]');return v&&v.querySelector('canvas')?.clientWidth&&!v.querySelector('.loading')&&!document.hidden?v.dataset.finaleReady:''})()",
            value->{
                if(ticket!=generation||!valid())return;
                if(!JSONObject.quote(id).equals(value)){
                    release();
                    badge.setVisibility(View.GONE);
                }else if(pausedId.equals(id)){
                    if(badge.getVisibility()!=View.VISIBLE)status("语音未开启  ·  点按重试");
                }else if(recognizer==null&&!asking&&!scheduled){
                    listen();
                }
                if(valid())host.ui.postDelayed(check,450);
            });
    }
    void permission(boolean ok){
        asking=false;
        if(!ok)pausedId=permissionId;
        if(!valid())return;
        if(!ok)fail("请允许麦克风权限");
        else checkPage();
    }
    private String permissionId="";
    private void listen(){
        if(!valid()||recognizer!=null||asking||pausedId.equals(id))return;
        if(!SpeechRecognizer.isRecognitionAvailable(host)){fail("手机语音服务不可用");return;}
        if(host.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){
            asking=true;permissionId=id;
            host.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},MIC);
            return;
        }
        status("正在开启手机麦克风");
        try{
            SpeechRecognizer sr=SpeechRecognizer.createSpeechRecognizer(host);
            recognizer=sr;
            sr.setRecognitionListener(new RecognitionListener(){
                boolean current(){return recognizer==sr&&valid();}
                public void onReadyForSpeech(Bundle data){
                    if(current())status("● 正在聆听  ·  说「播放结算视频」  ·  点按暂停");
                }
                public void onBeginningOfSpeech(){if(current())status("● 正在听  ·  点按暂停");}
                public void onRmsChanged(float rms){}
                public void onBufferReceived(byte[] data){}
                public void onEndOfSpeech(){}
                public void onPartialResults(Bundle data){}
                public void onEvent(int type,Bundle data){}
                public void onError(int error){
                    if(!current())return;
                    if(error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT||error==SpeechRecognizer.ERROR_NO_MATCH){
                        again();
                    }else if(error==SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS){
                        fail("请在系统设置中允许麦克风");
                    }else if(error==SpeechRecognizer.ERROR_RECOGNIZER_BUSY&&failures++<2){
                        release();schedule(1400);
                    }else fail("手机语音服务未就绪");
                }
                public void onResults(Bundle data){
                    if(!current())return;
                    ArrayList<String> results=data==null?null:data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String best=results==null||results.isEmpty()?null:results.get(0);
                    if(!FinaleIntent.matches(best,kit)){again();return;}
                    String accepted=id,model=kit;
                    sentId=id;
                    stop();
                    host.triggerFinale(model,accepted);
                }
            });
            Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,"zh-CN");
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1);
            started=SystemClock.elapsedRealtime();
            sr.startListening(intent);
            host.ui.postDelayed(timeout,30000);
        }catch(RuntimeException err){fail("无法开启手机语音");}
    }
    private void schedule(int ms){
        scheduled=true;host.ui.postDelayed(retry,ms);
    }
    private void again(){
        release();
        fastEnds=SystemClock.elapsedRealtime()-started<700?fastEnds+1:0;
        if(fastEnds>2){fail("手机语音服务未就绪");return;}
        status("等待语音  ·  点按暂停");
        schedule(420);
    }
    void sendFailed(String key){
        if(sentId.equals(key)){sentId="";pausedId=key;}
    }
}
