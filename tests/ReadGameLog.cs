using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal class ReadGameLog{
    static void Main(string[] args){
        Console.OutputEncoding=new UTF8Encoding(false);
        if(args.Length==1&&args[0]=="--check-settings"){
            Console.WriteLine(LogSettings.Update(LogSettings.FindGameDirectory(),"get"));
            return;
        }
        var reader=new GameLogReader(args[0]);
        var json=new JavaScriptSerializer{MaxJsonLength=32000000};
        Console.WriteLine(json.Serialize(reader.Read(args.Length<2 || args[1]!="--live")));
    }
}
