using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

// Godot reads override.cfg next to the game executable at startup. Never
// merge, overwrite or remove a user-authored file, even if our UI is stale.
internal static class LogSettings {
    const string Game="Buckshot Roulette";
    static byte[] Settings(string name){
        return Encoding.ASCII.GetBytes("; "+name+" - per-line logging\n[application]\nrun/flush_stdout_on_print=true\n");
    }
    static readonly byte[] Config=Settings("EvilEye");
    static readonly byte[][] Supported={Config,Settings("EvilLedger"),Settings("RoundWatch")};

    public static string FindGameDirectory(){
        var steam=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
        if(String.IsNullOrEmpty(steam))return null;
        var libraries=new HashSet<string>(StringComparer.OrdinalIgnoreCase){Path.GetFullPath(steam)};
        var file=Path.Combine(steam,@"steamapps\libraryfolders.vdf");
        if(File.Exists(file)){
            foreach(string line in File.ReadLines(file)){
                var match=Regex.Match(line,@"^\s*""path""\s+""([A-Za-z]:[^""]+)""");
                if(match.Success)libraries.Add(Path.GetFullPath(match.Groups[1].Value.Replace(@"\\",@"\")));
            }
        }
        foreach(string root in libraries){
            var dir=Path.Combine(root,"steamapps","common",Game,Game+"_windows");
            if(File.Exists(Path.Combine(dir,Game+".exe")))return dir;
        }
        return null;
    }
    public static string Update(string dir,string action){
        if(String.IsNullOrEmpty(dir)||!File.Exists(Path.Combine(dir,Game+".exe")))return "missing";
        string path=Path.Combine(dir,"override.cfg");
        var file=new FileInfo(path);
        if(file.Exists){
            if((file.Attributes&FileAttributes.ReparsePoint)!=0 ||
                !Supported.Any(setting=>setting.Length==file.Length))return "custom";
            var existing=File.ReadAllBytes(path);
            if(!Supported.Any(setting=>setting.SequenceEqual(existing)))return "custom";
            if(action!="off")return "on";
            File.Delete(path);
            return "off";
        }
        if(action!="on")return "off";
        using(var stream=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))
            stream.Write(Config,0,Config.Length);
        return "on";
    }
}
