using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed partial class EvilEye {
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr handle,out Rect rect);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr handle,ref Point origin);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr handle);
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr handle,int id,uint modifiers,uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr handle,int id);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll",EntryPoint="GetWindowLongW")] private static extern int GetStyle(IntPtr handle,int item);
    [DllImport("user32.dll",EntryPoint="SetWindowLongW")] private static extern int SetStyle(IntPtr handle,int item,int value);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr handle,IntPtr after,int x,int y,int width,int height,uint flags);
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int left,top,right,bottom; }
    private const int ExStyle=-20, TopmostStyle=0x8, Transparent=0x20, Layered=0x80000, NoActivate=0x8000000;
    private const int LockId=7120, FirstAction=7121;
    private readonly Timer followTimer=new Timer{Interval=240};
    private readonly Timer dragTimer=new Timer{Interval=15};
    private readonly Timer unlockTimer=new Timer{Interval=35};
    private readonly Stopwatch hoverHold=new Stopwatch(), fallbackUnlock=new Stopwatch();
    private bool waitForKeyUp;
    private readonly string[] actionNames={"live","blank","target","undo"};
    private readonly bool[] bound=new bool[4];
    private NotifyIcon tray;
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] private static extern uint ExtractIconEx(string file,int index,IntPtr large,out IntPtr small,uint count);
    [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr icon);
    private static Icon SmallIcon(){
        IntPtr handle;
        if(ExtractIconEx(Application.ExecutablePath,0,IntPtr.Zero,out handle,1)!=1 || handle==IntPtr.Zero)return null;
        try{return (Icon)Icon.FromHandle(handle).Clone();}
        finally{DestroyIcon(handle);}
    }
    private bool overlay=true,ready,follow=true,locked,lockKey,keysActive,hiddenByGame,attachedToGame;
    private bool tracking;
    private string mode="hud",lastInfo="";
    private int contentHeight=219,sizePercent=100,alpha=95,xPart=1000,yPart;
    private IntPtr game;
    private Point dragStart;
    private Rectangle available,limits;
    private DateTime nextLookup;
    private Size rounded;
    internal Func<IntPtr> LocateGame = FindGame;
    internal Keys LockKeyCode=Keys.F8;
    internal Func<Keys,bool> UnlockKeyDown=key=>(GetAsyncKeyState((int)key)&0x8000)!=0;
    internal Func<Point> UnlockPointer=()=>Cursor.Position;
    internal bool IsLocked {get{return locked;}}
    protected override bool ShowWithoutActivation {get{return overlay;}}

    private static IntPtr FindGame(){
        IntPtr found=IntPtr.Zero;
        foreach(var p in Process.GetProcessesByName("Buckshot Roulette")){
            using(p){
                try{
                    if(found==IntPtr.Zero)found=p.MainWindowHandle;
                }catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
            }
        }
        return found;
    }

    private void InitializeOverlay(Rectangle work){
        normal=new Rectangle(work.X+(work.Width-Width)/2,work.Y+(work.Height-Height)/2,Width,Height);
        MinimumSize=Size.Empty;
        FormBorderStyle=FormBorderStyle.None;
        StartPosition=FormStartPosition.Manual;
        Bounds=new Rectangle(work.Right-346,work.Top+14,332,219);
        followTimer.Tick+=delegate{RefreshOverlay();};
        dragTimer.Tick+=delegate{DragFrame();};
        unlockTimer.Tick+=delegate{CheckUnlock();};
        FormClosed+=delegate{
            followTimer.Stop();dragTimer.Stop();unlockTimer.Dispose();
            ready=false;
            BindKeys(false);
            if(tray!=null){tray.Visible=false;var image=tray.Icon;tray.Dispose();if(image!=Icon)image.Dispose();}
        };
    }
    private void EnsureTray(){
        if(tray!=null||!ShowInTaskbar)return;
        var menu=new ContextMenuStrip();
        menu.Items.Add("恢复悬浮窗",null,delegate{Recover("restore");});
        menu.Items.Add("打开完整面板",null,delegate{Recover("full");});
        menu.Items.Add("退出记弹器",null,delegate{Close();});
        tray=new NotifyIcon{Icon=SmallIcon()??Icon,Text="EvilEye 邪眼 · 双击恢复悬浮窗",ContextMenuStrip=menu,Visible=true};
        tray.DoubleClick+=delegate{Recover("restore");};
    }
    private void Recover(string action){
        SetLocked(false);
        hiddenByGame=false;
        Show();
        WindowState=FormWindowState.Normal;
        SendUI("command|"+action);
        Activate();
    }
    private void SendUI(string message){
        if(!IsDisposed && view.CoreWebView2!=null && view.CoreWebView2.Source==Home)
            view.CoreWebView2.PostWebMessageAsString(message);
    }
    private static int Limit(int value,int low,int high){return Math.Min(high,Math.Max(low,value));}
    private static int Read(string text,int low,int high,int fallback){
        int n;return int.TryParse(text,out n)?Limit(n,low,high):fallback;
    }
    private bool HandleOverlayMessage(string msg){
        if(msg=="tracking:on"||msg=="tracking:off"){
            tracking=msg=="tracking:on";
            if(tracking)BindKeys(false);
            return true;
        }
        if(msg=="drag"){
            if(overlay&&!locked&&mode!="dialog"){
                dragStart=new Point(Cursor.Position.X-Left,Cursor.Position.Y-Top);
                dragTimer.Start();
            }
            return true;
        }
        if(msg=="lock"){SetLocked(!locked);return true;}
        if(msg=="quit"){BeginInvoke(new Action(Close));return true;}
        if(!msg.StartsWith("hud|"))return false;
        string[] parts=msg.Split('|');
        if(parts.Length!=8)return true;
        EnsureTray();
        if(parts[1]=="full"){
            if(overlay)LeaveOverlay();
            return true;
        }
        mode=parts[1];
        contentHeight=Read(parts[2],44,770,219);
        sizePercent=Read(parts[3],75,135,100);
        alpha=Read(parts[4],50,100,95);
        follow=parts[5]=="1";
        xPart=Read(parts[6],0,1000,1000);
        yPart=Read(parts[7],0,1000,0);
        if(!overlay){
            normal=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            originalState=WindowState;
            WindowState=FormWindowState.Normal;
            MinimumSize=Size.Empty;
            FormBorderStyle=FormBorderStyle.None;
            overlay=true;
        }
        if(mode=="dialog"&&locked)SetLocked(false);
        if(!ready){
            ready=true;
            TopMost=true;
            lockKey=RegisterHotKey(Handle,LockId,0x4003,(uint)LockKeyCode);
            followTimer.Start();
        }
        RefreshOverlay();
        return true;
    }
    private void LeaveOverlay(){
        followTimer.Stop();dragTimer.Stop();
        ready=false;
        SetLocked(false);
        BindKeys(false);
        overlay=false;
        lastInfo="";
        hiddenByGame=false;
        Region=null;rounded=Size.Empty;
        if(ShowInTaskbar)Opacity=1;
        TopMost=false;
        view.ZoomFactor=1;
        FormBorderStyle=FormBorderStyle.Sizable;
        MinimumSize=new Size((int)(368*scale),(int)(440*scale));
        if(!Screen.FromRectangle(normal).WorkingArea.IntersectsWith(normal))
            normal.Location=Screen.PrimaryScreen.WorkingArea.Location;
        Bounds=normal;
        WindowState=originalState;
    }
    private void BindKeys(bool enabled){
        if(!ready&&lockKey){
            UnregisterHotKey(Handle,LockId);lockKey=false;
        }
        if(keysActive==enabled)return;
        keysActive=enabled;
        for(int i=0;i<bound.Length;i++){
            if(bound[i])UnregisterHotKey(Handle,FirstAction+i);
            bound[i]=enabled&&RegisterHotKey(Handle,FirstAction+i,0x4003,(uint)(Keys.D1+i));
        }
    }
    protected override void WndProc(ref Message m){
        // Let the game retain mouse activation for the normal HUD. Dialogs accept focus for text fields.
        if(m.Msg==0x21 && overlay && attachedToGame && mode!="dialog" && GetForegroundWindow()==game){
            m.Result=new IntPtr(3);
            return;
        }
        if(m.Msg==0x0312 && overlay){
            int id=m.WParam.ToInt32();
            if(id==LockId){
                // A delayed WM_HOTKEY for the press already handled by the
                // fallback must not switch click-through straight back on.
                if(locked||!fallbackUnlock.IsRunning||fallbackUnlock.ElapsedMilliseconds>250)
                    SetLocked(!locked);
            }
            else if(id>=FirstAction&&id<FirstAction+4&&mode!="dialog"&&
                    (ContainsFocus||(game!=IntPtr.Zero&&GetForegroundWindow()==game)))
                SendUI("command|"+actionNames[id-FirstAction]);
            return;
        }
        base.WndProc(ref m);
    }
    private void SetLocked(bool value){
        if(value&&(!overlay||mode=="dialog"||!lockKey))return;
        locked=value;
        hoverHold.Reset();
        waitForKeyUp=locked&&UnlockKeyDown(LockKeyCode);
        unlockTimer.Enabled=locked;
        if(overlay)UpdateOpacity();
        if(ready)RefreshOverlay();
    }
    private void CheckUnlock(){
        if(!locked)return;
        // Only sample the unlock chord while click-through is active.
        bool key=UnlockKeyDown(LockKeyCode);
        if(waitForKeyUp){
            if(key)return;
            waitForKeyUp=false;
        }
        bool modifiers=UnlockKeyDown(Keys.ControlKey)&&UnlockKeyDown(Keys.Menu);
        if(modifiers&&key){
            fallbackUnlock.Restart();
            SetLocked(false);
            return;
        }
        if(!modifiers||!Visible||IsIconic(Handle)||!Bounds.Contains(UnlockPointer())){
            hoverHold.Reset();
            return;
        }
        if(!hoverHold.IsRunning)hoverHold.Start();
        if(hoverHold.ElapsedMilliseconds>=1000)SetLocked(false);
    }
    private void UpdateOpacity(){
        double opacity=!ShowInTaskbar?0:mode=="dialog"?1:alpha/100.0;
        if(locked)opacity=Math.Min(opacity,.995);
        if(Math.Abs(Opacity-opacity)>.002)Opacity=opacity;
        int style=GetStyle(Handle,ExStyle);
        int desired=locked?style|Layered|Transparent|NoActivate:style&~(Transparent|NoActivate);
        if(!locked&&opacity==1)desired &= ~Layered;
        if(style!=desired)SetStyle(Handle,ExStyle,desired);
    }
    private void DragFrame(){
        int x=Limit(Cursor.Position.X-dragStart.X,limits.Left,limits.Right);
        int y=Limit(Cursor.Position.Y-dragStart.Y,limits.Top,limits.Bottom);
        if((Control.MouseButtons&MouseButtons.Left)!=0){
            Place(x,y,Width,Height);
            return;
        }
        dragTimer.Stop();
        xPart=Relative(x-limits.Left,limits.Width);
        yPart=Relative(y-limits.Top,limits.Height);
        SendUI("placement|"+xPart+"|"+yPart);
        RefreshOverlay();
    }
    private static int Relative(int v,int range){
        if(v<=12)return 0;
        if(range-v<=12)return 1000;
        return (int)Math.Round(1000.0*v/range);
    }
    private void Place(int x,int y,int w,int h){
        if(Left!=x||Top!=y||Width!=w||Height!=h)
            SetWindowPos(Handle,IntPtr.Zero,x,y,w,h,0x0014); // preserve Z order and game focus
    }
    private void RefreshOverlay(){
        if(!ready||dragTimer.Enabled)return;
        if(game!=IntPtr.Zero&&!IsWindow(game))game=IntPtr.Zero;
        if(game==IntPtr.Zero&&DateTime.UtcNow>=nextLookup){
            nextLookup=DateTime.UtcNow.AddMilliseconds(1000);
            game=LocateGame();
        }
        bool attached=follow&&game!=IntPtr.Zero;
        if(attached&&IsIconic(game)){
            if(mode!="dialog"&&!ContainsFocus){
                if(!hiddenByGame){hiddenByGame=true;BindKeys(false);Hide();}
                return;
            }
            attached=false;
        }
        if(hiddenByGame){hiddenByGame=false;Show();}
        if(WindowState==FormWindowState.Minimized){BindKeys(false);return;}
        var screen=attached?Screen.FromHandle(game):Screen.FromHandle(Handle);
        available=screen.WorkingArea;
        Point pt=new Point();
        Rect rect;
        if(attached&&GetClientRect(game,out rect)&&ClientToScreen(game,ref pt)){
            var clipped=Rectangle.Intersect(screen.WorkingArea,new Rectangle(pt.X,pt.Y,rect.right,rect.bottom));
            if(clipped.Width>=260&&clipped.Height>=160)available=clipped;
            else attached=false;
        }else attached=false;
        attachedToGame=attached;
        BindKeys(!tracking&&(ContainsFocus||(game!=IntPtr.Zero&&GetForegroundWindow()==game)));
        UpdateOpacity();
        ApplyLayout(available);
        // WinForms' cached TopMost property can stay true after Windows
        // drops WS_EX_TOPMOST. Repair only the HUD, without activating it.
        if((GetStyle(Handle,ExStyle)&TopmostStyle)==0)
            SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x0013); // NOSIZE | NOMOVE | NOACTIVATE
        string hotkeys="";
        for(int i=0;i<bound.Length;i++)if(keysActive&&!bound[i])hotkeys+=(i+1).ToString();
        string info=String.Join("|","overlay",attached?"1":"0",available.Width,available.Height,
            locked?"1":"0",lockKey?"1":"0",hotkeys);
        if(lastInfo!=info){lastInfo=info;SendUI(info);}
    }
    private void ApplyLayout(Rectangle area){
        int inset=Limit(area.Height/72,6,24);
        int logicalWidth=mode=="mini"?264:mode=="dialog"?394:332;
        double baseScale=Math.Max(.79,Math.Min(1.35,Math.Min(area.Width/1800.0,area.Height/1012.0)));
        double zoom=baseScale*sizePercent/100.0;
        if(mode=="dialog")zoom=Math.Max(.90,Math.Min(baseScale,1.18));
        zoom=Math.Min(zoom,(area.Width-2*inset)/(double)logicalWidth);
        if(mode!="dialog")zoom=Math.Min(zoom,(area.Height-2*inset)/(double)contentHeight);
        int w=(int)Math.Ceiling(zoom*logicalWidth);
        int h=Math.Min(area.Height-2*inset,(int)Math.Ceiling(zoom*contentHeight));
        limits=new Rectangle(area.X+inset,area.Y+inset,Math.Max(0,area.Width-w-2*inset),Math.Max(0,area.Height-h-2*inset));
        Place(limits.X+(int)Math.Round(limits.Width*xPart/1000.0),limits.Y+(int)Math.Round(limits.Height*yPart/1000.0),w,h);
        double factor=zoom*96/Math.Max(96u,GetDpiForWindow(Handle));
        if(Math.Abs(view.ZoomFactor-factor)>.001)view.ZoomFactor=factor;
        if(rounded!=Size){
            rounded=Size;
            int d=Math.Min(Math.Min(w,h),Math.Max(8,(int)Math.Round(zoom*28)));
            using(var path=new GraphicsPath()){
                path.AddArc(0,0,d,d,180,90);path.AddArc(w-d,0,d,d,270,90);
                path.AddArc(w-d,h-d,d,d,0,90);path.AddArc(0,h-d,d,d,90,90);
                path.CloseFigure();
                Region=new Region(path);
            }
        }
    }
}
