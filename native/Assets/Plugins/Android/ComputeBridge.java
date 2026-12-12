package com.rnaud.playground;
import android.app.Activity;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONTokener;

public final class ComputeBridge {
    private WebView page;
    private final Activity host;
    private volatile boolean busy;
    private volatile String result;
    private final String url;
    public ComputeBridge(Activity activity,int game){
        host=activity;
        url="https://rnaud.github.io/playground/"+(game==35?"village":"nedo-lab")+"/compute.html";
        host.runOnUiThread(()->{
            page=new WebView(host);
            page.getSettings().setJavaScriptEnabled(true);
            page.getSettings().setDomStorageEnabled(true);
            page.setWebViewClient(new WebViewClient());
            page.loadUrl(url);
        });
    }
    public String poll(String message){
        if(busy)return null;
        if(result!=null){String s=result;result=null;return s;}
        busy=true;
        host.runOnUiThread(()->{
            if(page==null||!url.equals(page.getUrl())){busy=false;return;}
            page.evaluateJavascript("window.pollCompute?.("+message+")",json->{
                try{Object s=new JSONTokener(json).nextValue();if(s instanceof String)result=(String)s;}
                catch(Exception ignored){}
                busy=false;
            });
        });
        return null;
    }
    public void stop(){
        host.runOnUiThread(()->{if(page!=null){page.stopLoading();page.destroy();page=null;}});
    }
}
