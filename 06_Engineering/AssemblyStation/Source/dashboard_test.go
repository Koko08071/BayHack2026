package main

import(
 "testing"
 "net/http/httptest"
 "strings"
)

func TestDashboard(t *testing.T){
 s:=newServer()
 for _,tc:=range []struct{path,contains string}{{"/","id=\"workbench\""}, {"/console","id=\"cameraPreview\""}, {"/display","<html"}}{
 r:=httptest.NewRequest("GET","http://127.0.0.1:8000"+tc.path,nil)
 r.RemoteAddr="127.0.0.1:52543"; w:=httptest.NewRecorder();s.serve(w,r)
 if w.Code!=200 || !strings.Contains(w.Body.String(),tc.contains){t.Errorf("missing %s %d",tc.path,w.Code)}
 if tc.path=="/"{
 for _,id:=range []string{"cameraPreview","cameraStart","toggle","qr","manualLoc","payload","handover","rescan","calibrate","replayVision","startVision"}{
 if strings.Count(w.Body.String(),"id=\""+id+"\"")!=1{t.Errorf("control missing or duplicated %s",id)}
 }
 }
 }
}
