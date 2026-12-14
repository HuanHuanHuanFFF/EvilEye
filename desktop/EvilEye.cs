using System;
using System.IO;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
using Windows.Media.Ocr;
using Windows.Globalization;

[assembly: System.Reflection.AssemblyTitle("EvilEye")]
[assembly: System.Reflection.AssemblyProduct("EvilEye")]
[assembly: System.Reflection.AssemblyVersion("1.0.2.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0.2")]
[assembly: System.Reflection.AssemblyDescription("恶魔轮盘多人模式记弹器 | Shell tracker for Buckshot Roulette multiplayer.")]

internal sealed partial class EvilEye : Form {
    private readonly WebView2 view = new WebView2();
    internal Func<string> GameDirectory=LogSettings.FindGameDirectory;
    // WebView2 localStorage depends on both profile directory and origin.
    // Keep both intact for upgrades, without moving the user's data.
    internal static string ProfileName(string root){
        foreach(var name in new[]{"EvilEye","EvilLedger","RoundWatch"})
            if(Directory.Exists(Path.Combine(root,name,"WebData")))return name;
        return "EvilEye";
    }
    private readonly string profile=ProfileName(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
    private string HostName {get{return profile.ToLowerInvariant()+".local";}}
    private string Home {get{return "https://"+HostName+"/index.html";}}
    private Rectangle normal;
    private FormWindowState originalState;
    private readonly float scale;
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [STAThread]
    static void Main(string[] args) {
        if (args.Length==2 && args[0]=="--test-ocr") {
            var output=System.Text.Encoding.UTF8.GetBytes(ReadNames(File.ReadAllBytes(args[1])).GetAwaiter().GetResult());
            using(var stream=Console.OpenStandardOutput())stream.Write(output,0,output.Length);
            return;
        }
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first,legacyFree;
        using(var guard = new Mutex(true, "Local\\EvilEye.Multiplayer", out first))
        using(var legacy = new Mutex(true, "Local\\EvilLedger.Multiplayer", out legacyFree)){
            if(!first||!legacyFree){
                MessageBox.Show("记弹器已在运行。可以从系统托盘恢复，或先退出旧版再启动邪眼。","EvilEye 邪眼 · 恶魔轮盘多人记弹器");
                return;
            }
            Application.Run(new EvilEye());
        }
    }
    public EvilEye(){
        Text="EvilEye 邪眼 · 恶魔轮盘多人记弹器";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(16,16,20);
        view.DefaultBackgroundColor=BackColor;
        using(var g=CreateGraphics()) scale=g.DpiX/96f;
        var work=Screen.FromControl(this).WorkingArea;
        MinimumSize=new Size((int)(368*scale), (int)(440*scale));
        Size=new Size(Math.Min((int)(1290*scale),work.Width),Math.Min((int)(932*scale),work.Height));
        StartPosition=FormStartPosition.CenterScreen;
        view.Dock=DockStyle.Fill;
        Controls.Add(view);
        InitializeOverlay(work);
        SetupFeed();
        Shown+=Start;
    }
    private async void Start(object sender,EventArgs args){
        try{
            var data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),profile,"WebData");
            var environment=await CoreWebView2Environment.CreateAsync(null,data);
            await view.EnsureCoreWebView2Async(environment);
            var w=view.CoreWebView2;
            w.SetVirtualHostNameToFolderMapping(HostName, AppDomain.CurrentDomain.BaseDirectory, CoreWebView2HostResourceAccessKind.Deny);
            w.Settings.AreDefaultContextMenusEnabled=false;
            w.Settings.IsStatusBarEnabled=false;
            w.Settings.IsZoomControlEnabled=false;
            w.Settings.AreHostObjectsAllowed=false;
            w.NewWindowRequested+=(s,e)=>e.Handled=true;
            w.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=Home;
            w.WebMessageReceived+=Receive;
            w.Navigate(Home);
        }catch(Exception e){
            MessageBox.Show("请确认已安装 Edge WebView2 运行时，并保留程序旁的文件。\n"+e.Message, Text);
            Close();
        }
    }
    private async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(e.Source!=Home)return;
        string msg=e.TryGetWebMessageAsString();
        if(msg=="flush:get"||msg=="flush:on"||msg=="flush:off"){
            string status;
            try{
                status=await Task.Run(()=>LogSettings.Update(GameDirectory(),msg.Substring(6)));
            }catch(Exception){status="error";}
            SendUI("flush|"+status);
            return;
        }
        if(msg=="feed:off"||msg=="feed:live"||msg=="feed:review"){
            ConfigureFeed(msg.Substring(5));return;
        }
        if(HandleOverlayMessage(msg))return;
        switch(msg){
            case "pin":TopMost=true;return;
            case "unpin":TopMost=false;return;
            case "compact":
                originalState=WindowState;
                normal=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
                WindowState=FormWindowState.Normal;
                var area=Screen.FromControl(this).WorkingArea;
                var sw=(int)(486*scale);
                Bounds=new Rectangle(area.Right-sw, area.Top,sw,Math.Min((int)(950*scale),area.Height));
                return;
            case "expand":
                if(normal.Width>0){Bounds=normal;WindowState=originalState;}
                return;
        }
        if(!msg.StartsWith("ocr:") || msg.Length>25000000 || msg.Length<42 || msg[40]!=':')return;
        string request=msg.Substring(4,37);
        string result;
        try{
            result=await ReadNames(Convert.FromBase64String(msg.Substring(41)));
        }catch(Exception ex){
            result="!"+ex.Message;
        }
        if(!IsDisposed && !view.IsDisposed && view.CoreWebView2.Source==Home)
            view.CoreWebView2.PostWebMessageAsString(request+result);
    }
    private static async Task<string> ReadNames(byte[] bytes){
        using(var stream=new InMemoryRandomAccessStream()){
            using(var writer=new DataWriter(stream)){
                writer.WriteBytes(bytes);
                await writer.StoreAsync();
                writer.DetachStream();
            }
            stream.Seek(0);
            var decoder=await BitmapDecoder.CreateAsync(stream);
            using(var bmp=await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore)){
                string text="";
                bool supported=false;
                for(int pass=0;pass<2;pass++){
                    if(pass==1){
                        // Dark scenes with warm text benefit from an inverted high-contrast channel.
                        var bytesCopy=new byte[bmp.PixelWidth*bmp.PixelHeight*4];
                        var buffer=bytesCopy.AsBuffer();
                        bmp.CopyToBuffer(buffer);
                        for(int i=0;i<bytesCopy.Length;i+=4)
                            bytesCopy[i]=bytesCopy[i+1]=bytesCopy[i+2]=(byte)(255-bytesCopy[i+2]);
                        bmp.CopyFromBuffer(buffer);
                    }
                    foreach(string language in new[]{"zh-Hans-CN","en-US"}){
                        var engine=OcrEngine.TryCreateFromLanguage(new Language(language));
                        if(engine==null)continue;
                        supported=true;
                        var result=await engine.RecognizeAsync(bmp);
                        text+=result.Text+"\n";
                    }
                }
                return supported ? text : "!请安装中文或英文 OCR 语言包";
            }
        }
    }
}
