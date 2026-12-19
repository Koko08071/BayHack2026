package com.bayhack.matter.live;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

public final class Main extends Activity {
    static final String HOME = "https://appassets.androidplatform.net";
    static final String SERVER = "";
    WebView web;
    ValueCallback<Uri[]> files;
    PermissionRequest pending;
    boolean opening;

    static WebView browser(Activity owner) {
        WebView v = new WebView(owner);
        v.setBackgroundColor(Color.BLACK);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        return v;
    }

    static boolean local(Uri uri) {
        return HOME.equals(uri.getScheme()+"://"+uri.getAuthority());
    }

    static String mime(String path) {
        String ext=MimeTypeMap.getFileExtensionFromUrl(path);
        if (ext.equals("js") || ext.equals("mjs")) return "application/javascript";
        if (ext.equals("glb")) return "model/gltf-binary";
        if (ext.equals("woff2")) return "font/woff2";
        if (ext.equals("webmanifest")) return "application/manifest+json";
        String type=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return type==null ? "application/octet-stream" : type;
    }

    static WebResourceResponse empty() {
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.rgb(250,250,251));
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        web=browser(this);
        web.setBackgroundColor(Color.rgb(250,250,251));
        setContentView(web);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri=req.getUrl();
                if("https".equals(uri.getScheme()) && "api.openai-next.com".equals(uri.getAuthority())
                    && !getSharedPreferences("station",0).getString("developer","").isEmpty()) return null;
                if(!local(uri)) return empty();
                String path=uri.getPath();
                if(path==null || !path.startsWith("/") || path.contains("..")) return empty();
                try {
                    if(path.equals("/")) path="/index.html";
                    if(path.equals("/runtime.js")){
                        String key=getSharedPreferences("station",0).getString("developer","");
                        byte[] data=("window.__matterAI="+org.json.JSONObject.quote(key)+";").getBytes("UTF-8");
                        return new WebResourceResponse("application/javascript","UTF-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(data));
                    }
                    String type=mime(path);
                    return new WebResourceResponse(type,type.startsWith("text")||type.contains("javascript")?"UTF-8":null,
                        getAssets().open(path.substring(1)));
                } catch(IOException e) {return empty();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req) {
                Uri uri=req.getUrl();
                if(local(uri)) return false;
                if(!req.isForMainFrame() || !"matter".equals(uri.getScheme()) || opening) return true;
                if("settings".equals(uri.getHost())) configure();
                if("assemble".equals(uri.getHost())){
                    String id=uri.getLastPathSegment();
                    if("19507D".equals(id)||"plane".equals(id)){
                        opening=true;
                        startActivity(new Intent(Main.this,Live.class).putExtra("model",id));
                    }
                }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                recreate();return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p) {
                if(files!=null) files.onReceiveValue(null);
                files=cb;
                try {startActivityForResult(p.createIntent(),30);}
                catch(ActivityNotFoundException e){files=null;cb.onReceiveValue(null);}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest req) {
                if(!local(req.getOrigin())||pending!=null){req.deny();return;}
                ArrayList<String> perms=new ArrayList<>();
                for(String res:req.getResources()){
                    if(res.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE))perms.add(Manifest.permission.RECORD_AUDIO);
                    else if(res.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE))perms.add(Manifest.permission.CAMERA);
                    else {req.deny();return;}
                }
                pending=req;
                requestPermissions(perms.toArray(new String[0]),31);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){if(pending==req)pending=null;}
        });
        web.loadUrl(HOME+"/index.html");
    }
    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] results){
        super.onRequestPermissionsResult(code,perms,results);
        if(code!=31||pending==null)return;
        PermissionRequest req=pending;pending=null;
        for(int n:results)if(n!=PackageManager.PERMISSION_GRANTED){req.deny();return;}
        if(results.length>0) req.grant(req.getResources()); else req.deny();
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==30&&files!=null){
            files.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));files=null;
        }
    }
    void configure() {
        SharedPreferences p=getSharedPreferences("station",0);
        LinearLayout box=new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(20*getResources().getDisplayMetrics().density);
        box.setPadding(pad,pad/2,pad,0);
        TextView intro=new TextView(this);
        intro.setText("优先通过 USB 连接电脑。无线使用时请连接电脑所在的局域网，并填入选模密钥。");
        box.addView(intro);
        EditText host=new EditText(this);
        host.setSingleLine();host.setText(p.getString("address",SERVER));host.setHint("电脑 IP 和端口");
        box.addView(host);
        EditText key=new EditText(this);
        key.setSingleLine();key.setHint("局域网选模密钥");key.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setText(p.getString("key",""));box.addView(key);
        EditText developer=new EditText(this);
        developer.setHint("开发者 AI 密钥（可选）");developer.setSingleLine();
        developer.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        developer.setText(p.getString("developer",""));box.addView(developer);
        CheckBox mirror=new CheckBox(this);mirror.setText("使用 45° 反射板镜像");mirror.setChecked(p.getBoolean("mirror",true));box.addView(mirror);
        AlertDialog dlg=new AlertDialog.Builder(this).setTitle("连接设置").setView(box).setNegativeButton("取消",null).setPositiveButton("保存",null).show();
        dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String addr=host.getText().toString().trim().replaceFirst("^http://","").replaceFirst("/$","");
            if(!addr.isEmpty() && !addr.contains(":")) addr+=":8000";
            if(!addr.isEmpty() && !validHost(addr)){host.setError("请填写局域网 IPv4 和端口");return;}
            if(!addr.equals(p.getString("address",SERVER)) && key.length()>0 && key.getText().toString().equals(p.getString("key",""))){
                key.setText(""); key.setError("地址已变更，请重新填写密钥或留空"); return;
            }
            String api=developer.getText().toString().trim();
            boolean reload=!api.equals(p.getString("developer",""));
            p.edit().putString("developer",api).putString("address",addr).putString("key",key.getText().toString().trim()).putBoolean("mirror",mirror.isChecked()).apply();
            dlg.dismiss();if(reload)web.reload();
        });
    }
    static boolean validHost(String address){
        if(!address.matches("(10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.])[0-9.]+:[1-9][0-9]{0,4}"))return false;
        String[] parts=address.split(":");
        return android.util.Patterns.IP_ADDRESS.matcher(parts[0]).matches() && Integer.parseInt(parts[1])<=65535;
    }
    @Override public void onBackPressed(){if(web.canGoBack()) web.goBack();else super.onBackPressed();}
    @Override protected void onResume(){super.onResume();opening=false;web.onResume();}
    @Override protected void onPause(){web.onPause();super.onPause();}
    @Override protected void onDestroy(){if(web!=null)web.destroy();super.onDestroy();}
}
