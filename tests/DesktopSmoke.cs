using System;
using System.IO;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.WinForms;

internal class DesktopSmoke {
    sealed class FakeWindow:Form { protected override bool ShowWithoutActivation {get{return true;}} }
    [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetStyle(IntPtr h,int item);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,int msg,IntPtr id,IntPtr param);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    static async Task CheckRepin(EvilEye form) {
        var foreground=GetForegroundWindow();
        if(!SetWindowPos(form.Handle,(IntPtr)(-2),0,0,0,0,0x13)||(GetStyle(form.Handle,-20)&8)!=0)
            throw new Exception("Cannot simulate dropped topmost style");
        await Task.Delay(520);
        if((GetStyle(form.Handle,-20)&8)==0)throw new Exception("HUD did not recover native topmost flag");
        if(foreground!=form.Handle&&GetForegroundWindow()==form.Handle)throw new Exception("Repin stole focus");
    }
    static void Hotkey(EvilEye form){
        if(!PostMessage(form.Handle,0x0312,(IntPtr)7120,(IntPtr)(((int)form.LockKeyCode<<16)|3)))
            throw new Exception("Could not post test hotkey");
    }
    static async Task CheckUnlocked(EvilEye form,WebView2 view,string reason){
        if(form.IsLocked||(GetStyle(form.Handle,-20)&0x8000020)!=0 ||
            await view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('.locked-note')")!="false")
            throw new Exception("Unlock failed: "+reason);
    }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [STAThread]
    static int Main() {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Application.EnableVisualStyles();
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER",Path.GetFullPath(".cache/check-profile"));
        var fake=new FakeWindow{FormBorderStyle=FormBorderStyle.None,ShowInTaskbar=false,Opacity=0,StartPosition=FormStartPosition.Manual,Bounds=new Rectangle(20,40,1120,645)};
        fake.Show();
        var form=new EvilEye();
        form.LockKeyCode=Keys.F23;
        bool chord=false,modifiers=false,hover=false;
        form.UnlockKeyDown=key=>key==Keys.F23?chord:modifiers;
        form.UnlockPointer=()=>hover?new Point(form.Left+10,form.Top+10):new Point(-100,-100);
        var fakeDir=Directory.CreateDirectory(Path.Combine(".cache","check-game-"+Guid.NewGuid().ToString("N"))).FullName;
        File.WriteAllText(Path.Combine(fakeDir,"Buckshot Roulette.exe"),"dummy");
        var config=Path.Combine(fakeDir,"override.cfg");
        if(EvilEye.ProfileName(fakeDir)!="EvilEye")throw new Exception("Incorrect new profile");
        foreach(var name in new[]{"RoundWatch","EvilLedger"}){
            var legacy=Directory.CreateDirectory(Path.Combine(fakeDir,name,"WebData"));
            if(EvilEye.ProfileName(fakeDir)!=name)throw new Exception("Old WebView profile not preserved");
            legacy.Delete();legacy.Parent.Delete();
            File.WriteAllText(config,"; "+name+" - per-line logging\n[application]\nrun/flush_stdout_on_print=true\n");
            if(LogSettings.Update(fakeDir,"get")!="on" || LogSettings.Update(fakeDir,"off")!="off" || File.Exists(config))
                throw new Exception("Legacy logging configuration not recognized");
        }
        form.GameDirectory=()=>fakeDir;
        form.LocateGame=()=>fake.Handle;
        DateTime session=DateTime.MinValue;
        form.GameSession=()=>session;
        form.logFile=Path.GetFullPath(".cache/test-current.log");
        var sample=File.ReadAllText("tests/fixture/session.txt").TrimEnd()+"\n";
        File.WriteAllText(form.logFile,sample);
        File.SetLastWriteTimeUtc(form.logFile,DateTime.UtcNow.AddDays(-1));
        var view=(WebView2)form.Controls[0];
        form.ShowInTaskbar=false;
        form.Opacity=0;
        var code=1;
        var report=".cache/desktop-check.txt";
        File.WriteAllText(report,"Starting test...\n");
        view.NavigationCompleted+=async (s,e)=>{
            try{
                if(!e.IsSuccess)throw new Exception(e.WebErrorStatus.ToString());
                if(!form.Text.StartsWith("EvilEye"))throw new Exception("Wrong desktop title");
                var web=view.CoreWebView2;
                await Task.Delay(300);
                await web.ExecuteScriptAsync("localStorage.clear(); if(!document.querySelector('.floating'))document.querySelector('.float-entry').click(); else document.querySelector('.tiny [aria-label=展开悬浮窗]')?.click()");
                await Task.Delay(300);
                string content=await web.ExecuteScriptAsync("[innerWidth,innerHeight,document.querySelector('.hud-frame').offsetHeight,window.devicePixelRatio]");
                File.AppendAllText(report,"First layout: "+form.Bounds+" "+content+"\n");
                if(!form.TopMost||form.FormBorderStyle!=FormBorderStyle.None||!fake.Bounds.Contains(form.Bounds)||Math.Abs(form.Right-fake.Right)>20)
                    throw new Exception("Expected docked HUD");
                int before=form.Width;
                fake.Bounds=new Rectangle(100,70,1460,810);
                await Task.Delay(520);
                File.AppendAllText(report,"After resize: "+form.Bounds+"\n");
                if(form.Width<=before||!fake.Bounds.Contains(form.Bounds)||Math.Abs(form.Right-fake.Right)>20)
                    throw new Exception("Game tracking failed");
                await CheckRepin(form);
                await web.ExecuteScriptAsync("document.querySelector('button[title=收起为悬浮条]').click()");
                await Task.Delay(250);
                if(form.Height>90||form.Width>300)throw new Exception("Fold failed "+form.Bounds);
                await web.ExecuteScriptAsync("document.querySelector('.tiny [aria-label=鼠标穿透]').click()");
                await Task.Delay(150);
                if(!form.IsLocked||(GetStyle(form.Handle,-20)&0x80020)!=0x80020)throw new Exception("Mouse passthrough failed");
                await CheckRepin(form);
                if(!form.IsLocked||(GetStyle(form.Handle,-20)&0x80020)!=0x80020)throw new Exception("Repin broke click through");
                Hotkey(form);
                await Task.Delay(150);
                await CheckUnlocked(form,view,"mini hotkey message");
                modifiers=chord=true;
                Hotkey(form);
                await Task.Delay(230);
                if(!form.IsLocked)throw new Exception("Holding the activation key immediately unlocked");
                chord=modifiers=false;
                await Task.Delay(130);
                chord=modifiers=true; // no WM_HOTKEY: key state alone must unlock
                await Task.Delay(180);
                await CheckUnlocked(form,view,"missed hotkey message");
                Hotkey(form); // late notification of the same press
                await Task.Delay(90);
                await CheckUnlocked(form,view,"late message must not re-lock");
                modifiers=chord=false;
                await Task.Delay(170);
                await web.ExecuteScriptAsync("document.querySelector('[aria-label=展开悬浮窗]').click()");
                await Task.Delay(200);
                await web.ExecuteScriptAsync("document.querySelector('.hud-head [title=完整面板]').click()");
                await Task.Delay(240);
                if(form.FormBorderStyle!=FormBorderStyle.Sizable||form.TopMost||(GetStyle(form.Handle,-20)&8)!=0)throw new Exception("Full window restore failed");
                File.AppendAllText(report,"PASS: recovered native topmost in HUD and locked mini without taking focus; full window unpinned.\n");
                File.AppendAllText(report,"PASS: borderless HUD, game movement/resize, mini mode, click-through styles, unlock, restored full window.\n");
                await web.ExecuteScriptAsync("document.querySelector('.float-entry').click()");
                await Task.Delay(280);
                if(form.FormBorderStyle!=FormBorderStyle.None||!form.TopMost)throw new Exception("Failed to return to HUD");
                await web.ExecuteScriptAsync("document.querySelector('.hud-head [title=悬浮设置]').click()");
                await Task.Delay(430);
                var check=await web.ExecuteScriptAsync("Math.abs(innerHeight-document.querySelector('.dialog-inner').offsetHeight)<10");
                if(check!="true")throw new Exception("Settings height mismatch "+await web.ExecuteScriptAsync("[innerHeight,document.querySelector('.dialog-inner').offsetHeight]"));
                await web.ExecuteScriptAsync("document.querySelector('.dialog-inner .switch button:nth-child(3)').click(); document.querySelector('.dialog-inner .full').click()");
                await Task.Delay(300);
                if(Math.Abs(form.Left-fake.Left)>20||Math.Abs(form.Bottom-fake.Bottom)>20)throw new Exception("Bottom left placement failed");
                fake.Bounds=new Rectangle(0,0,2560,1440);
                await Task.Delay(420);
                File.AppendAllText(report,"Large game: "+form.Bounds+"\n");
                if(form.Width>460||form.Height>300)throw new Exception("HUD too large");
                using(var stream=File.Create(".cache/native-hud.png")){
                    await web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,stream);
                }
                await web.ExecuteScriptAsync("document.querySelector('.hud-head [title=完整面板]').click()");
                await Task.Delay(240);
                File.AppendAllText(report,"PASS: switched back to HUD, auto-sized settings and bottom left placement.\n");
                await web.ExecuteScriptAsync("document.querySelector('nav .sync-button').click()");
                await Task.Delay(350);
                if(File.Exists(config))throw new Exception("Settings must be opt-in");
                await web.ExecuteScriptAsync("document.querySelector('dialog .flush-setting button').click()");
                await Task.Delay(350);
                if(!File.Exists(config)||!File.ReadAllText(config).Contains("[application]\nrun/flush_stdout_on_print=true\n"))throw new Exception("Could not enable line flushing");
                await web.ExecuteScriptAsync("document.querySelector('dialog .flush-setting button').click()");
                await Task.Delay(350);
                if(File.Exists(config))throw new Exception("Could not remove our config");
                File.WriteAllText(config,"existing user settings");
                await web.ExecuteScriptAsync("document.querySelector('dialog .flush-setting button').click()");
                await Task.Delay(350);
                if(File.ReadAllText(config)!="existing user settings"||await web.ExecuteScriptAsync("document.querySelector('dialog .flush-setting').innerText.includes('保留')")!="true")throw new Exception("Protection for existing settings failed");
                await web.ExecuteScriptAsync("document.querySelector('dialog .icon').click()");
                File.AppendAllText(report,"PASS: log configuration opt-in, one-click disable and foreign file protection.\n");
                check=await web.ExecuteScriptAsync("document.querySelectorAll('.item').length");
                if(check!="10")throw new Exception("Expected all 10 items, got "+check);
                foreach(var lang in new[]{"zh","en"}){
                var data=Convert.ToBase64String(File.ReadAllBytes(".cache/"+lang+".png"));
                await web.ExecuteScriptAsync("document.querySelector('.scan').click()");
                await Task.Delay(150);
                await web.ExecuteScriptAsync("(async()=>{let f=await (await fetch('data:image/png;base64,"+data+"')).blob();let d=new DataTransfer();d.items.add(new File([f],'items.png',{type:'image/png'}));let u=document.querySelector('input[type=file]');u.files=d.files;u.dispatchEvent(new Event('change',{bubbles:true}))})()");
                for(int n=0;n<70;n++){
                    await Task.Delay(150);
                    check=await web.ExecuteScriptAsync("document.querySelectorAll('.choices button').length");
                    if(check=="10")break;
                }
                if(check!="10")throw new Exception("Unexpected OCR results: "+check+" "+await web.ExecuteScriptAsync("document.querySelector('dialog').innerText"));
                File.AppendAllText(report,"PASS: WebView2 loaded and identified all 10 "+lang+" item labels through the native bridge.\n");
                if(lang=="zh"){
                    await web.ExecuteScriptAsync("document.querySelector('dialog .icon').click()");
                    await Task.Delay(100);
                }
                }
                await web.ExecuteScriptAsync("document.querySelector('.choices button').click()");
                await Task.Delay(120);
                check=await web.ExecuteScriptAsync("!!document.querySelector('.results button.live')");
                if(check!="true")throw new Exception("Item confirmation did not open");
                await web.ExecuteScriptAsync("document.querySelector('.results button.live').click()");
                await Task.Delay(120);
                check=await web.ExecuteScriptAsync("document.querySelector('.gauge-number b').textContent");
                if(check!="\"100%\"")throw new Exception("Incorrect probability: "+check);
                await web.ExecuteScriptAsync("document.querySelector('nav button[title=窗口置顶]').click();document.querySelector('nav button[title=紧凑模式]').click()");
                await Task.Delay(300);
                if(!form.TopMost || form.Width>form.Height)throw new Exception("Pin or compact failed");
                check=await web.ExecuteScriptAsync("typeof navigator.mediaDevices.getDisplayMedia");
                if(check!="\"function\"")throw new Exception("No window capture support");
                await web.ExecuteScriptAsync("localStorage.clear()");
                File.AppendAllText(report,"PASS: Confirmed item, updated gauge, window pinning, compact resize, screen picker API available.\n");
                await web.ExecuteScriptAsync("document.querySelector('.float-entry').click()");
                session=DateTime.UtcNow;
                await Task.Delay(1500);
                check=await web.ExecuteScriptAsync("document.querySelector('.hud-head .sync-button').innerText");
                if(check!="\"等日志\"")throw new Exception("Stale file should not load: "+check);
                var start=sample.IndexOf("[10:00:05]");
                var end=sample.IndexOf("[10:00:06]");
                var preview=sample.Substring(start,end-start).Replace("[10:00:05]: sorting packet:","sending packet with target 0:");
                File.WriteAllText(form.logFile,sample.Substring(0,start));
                await Task.Delay(400);
                var watch=System.Diagnostics.Stopwatch.StartNew();
                File.AppendAllText(form.logFile,preview);
                bool previewSeen=false;
                for(int i=0;i<25;i++){
                    previewSeen=await web.ExecuteScriptAsync("document.querySelector('.hud-head .sync-button').innerText==='装填中' && document.querySelector('.probabilities .live strong').innerText==='3'")=="true";
                    if(previewSeen)break;
                    await Task.Delay(15);
                }
                if(!previewSeen||watch.ElapsedMilliseconds>=400)throw new Exception("Slow or missing load preview");
                File.AppendAllText(report,"PASS: first complete load broadcast to WebView counts in "+watch.ElapsedMilliseconds+" ms.\n");
                File.AppendAllText(form.logFile,preview+sample.Substring(start));
                await Task.Delay(850);
                if(await web.ExecuteScriptAsync("document.querySelector('.hud-round').innerText.includes('1 轮')")!="true")throw new Exception("Duplicate reload");
                check=await web.ExecuteScriptAsync("document.querySelector('.probabilities b.live').innerText");
                if(check!="\"40%\"")throw new Exception("Failed attach-mid-game: "+check);
                using(var stream=File.Create(".cache/native-live.png")){
                    await web.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,stream);
                }
                var extra="[10:00:10]: sorting packet: { \"packet alias\": \"interact with item\", \"sent_from\": \"host\", \"socket_number\": 1, \"item_socket_number\":1, \"local_grid_index\":5, \"item_id\":2, \"stealing_item\":false,\"current_shell_in_chamber\":\"blank\" }";
                File.AppendAllText(form.logFile,extra);
                await Task.Delay(470);
                if(await web.ExecuteScriptAsync("document.querySelector('.probabilities b.live').innerText")!="\"40%\"")throw new Exception("Partial line consumed");
                File.AppendAllText(form.logFile,"\n");
                await Task.Delay(580);
                if(await web.ExecuteScriptAsync("document.querySelector('.probabilities b.live').innerText")!="\"0%\"")throw new Exception("Append did not update HUD");
                File.WriteAllText(form.logFile,sample);
                await Task.Delay(680);
                if(await web.ExecuteScriptAsync("document.querySelector('.probabilities b.live').innerText")!="\"40%\"")throw new Exception("Log replacement not detected");
                session=DateTime.MinValue;
                await Task.Delay(1500);
                if(await web.ExecuteScriptAsync("document.querySelector('.hud-head .sync-button').innerText")!="\"已离线\"")throw new Exception("Game close missed");
                session=DateTime.UtcNow;
                File.SetLastWriteTimeUtc(form.logFile,session);
                await Task.Delay(1500);
                if(await web.ExecuteScriptAsync("document.querySelector('.hud-head .sync-button').innerText")!="\"同步中\"")throw new Exception("Game restart missed");
                await web.ExecuteScriptAsync("document.querySelector('.hud-head [aria-label=鼠标穿透]').click()");
                await Task.Delay(150);
                if(!form.IsLocked)throw new Exception("Cannot lock while tracking");
                modifiers=true;
                await Task.Delay(1100);
                if(!form.IsLocked)throw new Exception("Unlocked outside HUD");
                hover=true;
                await Task.Delay(350);
                if(!form.IsLocked)throw new Exception("Short hover unlocked HUD");
                await Task.Delay(920);
                await CheckUnlocked(form,view,"Ctrl+Alt hover during live tracking");
                modifiers=hover=false;
                File.AppendAllText(report,"PASS: hotkey message, held key, missed/late message, live hover fallback and styles.\n");
                await web.ExecuteScriptAsync("localStorage.clear()");
                File.AppendAllText(report,"PASS: stale file ignored, live join, public and private observations, incomplete line, append, replacement, process exit and restart.\n");
                code=0;
            }catch(Exception error){File.AppendAllText(report,error.ToString());}
            finally{form.Close();fake.Close();File.Delete(config);File.Delete(Path.Combine(fakeDir,"Buckshot Roulette.exe"));Directory.Delete(fakeDir);}
        };
        Application.Run(form);
        return code;
    }
}
