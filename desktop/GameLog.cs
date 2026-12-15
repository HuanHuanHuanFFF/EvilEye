using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Row = System.Collections.Generic.Dictionary<string,object>;

// Local logfile only. Never send the original packet, account IDs or a raw sequence to the WebView.
internal sealed class GameLogParser {
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    readonly Dictionary<string,int> seats=new Dictionary<string,int>();
    readonly Dictionary<string,string> names=new Dictionary<string,string>();
    readonly Dictionary<int,string> roster=new Dictionary<int,string>();
    string account="",time="";
    int me=-1;
    static readonly Regex Stamp=new Regex(@"^\[(\d{1,2}:\d{1,2}:\d{1,2})\]: sorting packet: (\{.*\})$",RegexOptions.Compiled);
    static readonly Regex Broadcast=new Regex(@"^sending packet with target \d+: (\{.*\})$");
    static readonly Regex User=new Regex(@"^online .*?steam id \.\.\. (\d+)");
    static readonly Regex Disconnect=new Regex(@"^instance user id to disconnect: (\d+)");
    static readonly Regex Health=new Regex(@"^updated health display with value: (\d+)");
    static readonly HashSet<string> Accepted=new HashSet<string>{
        "first round routine","grab item","place item","load shotgun routine","interact with item",
        "secondary item interaction","shoot user","end turn","pass turn","game conclusion","initial instance setup"
    };
    static int Num(Row row,string key){return Convert.ToInt32(row[key]);}
    static string Kind(object o){
        var s=o as string;
        return s=="live"||s=="blank"?s:null;
    }
    void ResetTable(){
        seats.Clear();names.Clear();roster.Clear();me=-1;
    }
    void ReadNames(string array){
        foreach(Row entry in json.Deserialize<Row[]>(array)){
            string name=Convert.ToString(entry["steam_name"]);
            names[Convert.ToString(entry["steam_id"])]=name.Length>10?name.Substring(0,10):name;
        }
    }
    Row Packet(string raw,bool preview=false){
        var p=json.Deserialize<Row>(raw);
        string alias=(string)p["packet alias"];
        if(preview&&alias!="load shotgun routine")return null;
        if(!Accepted.Contains(alias)||Convert.ToString(p["sent_from"])!="host")return null;
        switch(alias){
            case "initial instance setup":
                ResetTable();
                return new Row{{"type","table"}};
            case "first round routine":{
                var list=new List<object>();
                foreach(var kv in roster)list.Add(new {seat=kv.Key,name=kv.Value});
                return new Row{{"type","round"},{"hp",Num((Row)p["round_dictionary"],"starting_health")},
                    {"first",Num(p,"first_turn_socket")},{"round",Num(p,"active_round_index")},
                    {"roster",list},{"present",p["sockets_to_begin_item_grabbing_on"]},{"me",me}};
            }
            case "grab item":
                return new Row{{"type","grab"},{"seat",Num(p,"socket_number")},{"id",Num(p,"item_id")}};
            case "place item":
                return new Row{{"type","place"},{"seat",Num(p,"socket_number")},{"cell",Num(p,"local_grid_index")}};
            case "load shotgun routine":{
                int live=0,blank=0;
                foreach(object shell in (System.Collections.IEnumerable)((Row)p["sequence_dictionary"])["sequence_visible"]){
                    if(Kind(shell)=="live")live++;
                    else if(Kind(shell)=="blank")blank++;
                    else throw new FormatException();
                }
                // The game can send custom loads above eight. The probability
                // engine validates its own supported range before enumeration.
                if(live+blank<1)throw new FormatException();
                return new Row{{"type",preview?"loading":"load"},{"live",live},{"blank",blank},{"first",Num(p,"first_turn_socket")}};
            }
            case "interact with item":{
                int id=Num(p,"item_id"),actor=Num(p,"socket_number");
                var d=new Row{{"type","item"},{"id",id},{"seat",actor},{"owner",Num(p,"item_socket_number")},
                    {"steal",(bool)p["stealing_item"]},{"cell",Num(p,"local_grid_index")}};
                // A discarded result is public. Inspection and phone outcomes belong only to the observer.
                if(id==5||(id==2&&actor==me&&me>=0))d["kind"]=Kind(p["current_shell_in_chamber"]);
                if(id==6&&actor==me&&me>=0&&Num(p,"phone_verbal_index")>=3){
                    d["offset"]=Num(p,"phone_verbal_index");
                    d["kind"]=Kind(p["phone_verbal_shell"]);
                }
                return d;
            }
            case "secondary item interaction":
                return new Row{{"type","secondary"},{"id",Num(p,"item_id")},{"seat",Num(p,"socket_number")},
                    {"target",Num(p,"item_selected_socket_number")}};
            case "shoot user":
                return new Row{{"type","shot"},{"seat",Num(p,"shooter_socket_self")},{"target",Num(p,"shooter_socket_target")},
                    {"kind",Kind(p["shooter_shell"])},{"left",Num(p,"shooter_sequence_length_after_eject")},{"double",(bool)p["barrel_sawed_off"]}};
            case "pass turn":
                return new Row{{"type","pass"},{"next",Num(p,"socket_to_pass_turn_to")}};
            case "end turn":
                return new Row{{"type","turn"},{"next",Num(p,"next_turn_socket")},{"empty",(bool)p["shotgun_empty"]},
                    {"from",Num(p,"from_socket")},{"pass",(bool)p["passing_next_turn"]},
                    {"winner",Num(p,"user_won_game_at_socket")}};
            case "game conclusion":return new Row{{"type","end"}};
        }
        return null;
    }
    public Row Parse(string line,bool replay){
        Row row=null;
        // A host broadcast can be on disk a full file buffer before the local sorted event.
        bool preview=!replay&&line.StartsWith("sending packet with target ")&&line.Contains("\"load shotgun routine\"");
        try{
            if(preview){
                var send=Broadcast.Match(line);
                if(!send.Success)return null;
                row=Packet(send.Groups[1].Value,true);
                if(row!=null)row["time"]="";
                return row;
            }
            if(line.StartsWith("online ")){
                account=User.Match(line).Groups[1].Value;
                return null;
            }
            if(line.StartsWith("initial instance setup with lobby array: ")){
                ResetTable();
                row=new Row{{"type","table"}};
                ReadNames(line.Substring(line.IndexOf('[')));
            }else if(line.StartsWith("lobby dict array after initial dictionary array fill: ")){
                ReadNames(line.Substring(line.IndexOf('[')));
            }else if(line.StartsWith("user dict after instance spawn: ")){
                Row user=json.Deserialize<Row>(line.Substring(line.IndexOf('{')));
                string uid=Convert.ToString(user["user_id"]);
                int seat=Num(user,"socket_number");
                if(uid==account&&account.Length>0)me=seat;
                seats[uid]=seat;
                roster[seat]=names.ContainsKey(uid)?names[uid]:"";
            }else if(line.StartsWith("instance user id to disconnect: ")){
                int seat;
                if(seats.TryGetValue(Disconnect.Match(line).Groups[1].Value,out seat)){
                    roster.Remove(seat);
                    row=new Row{{"type","leave"},{"seat",seat}};
                }
            }else if(line.StartsWith("updated health display with value: ")){
                row=new Row{{"type","health"},{"hp",int.Parse(Health.Match(line).Groups[1].Value)}};
            }else if(line.StartsWith("user entered scene: menu")){
                ResetTable();row=new Row{{"type","end"}};
            }else if(line.Length>0&&line[0]=='['&&line.Contains("sorting packet:")&&line.Contains("\"packet alias\"")){
                var stamp=Stamp.Match(line);
                if(!stamp.Success)return null;
                time=stamp.Groups[1].Value;
                row=Packet(stamp.Groups[2].Value);
            }
        }catch(Exception e){
            if(!(e is FormatException||e is ArgumentException||e is InvalidOperationException||
                e is KeyNotFoundException||e is InvalidCastException||e is OverflowException||e is NullReferenceException))throw;
            if(preview)return null;
            row=new Row{{"type","malformed"}};
        }
        if(row!=null)row["time"]=time;
        return row;
    }
}

// Remember a short tail at the last byte boundary. Restart if a file is
// replaced/truncated, even if the new log has already grown past the cursor.
internal sealed class GameLogReader {
    readonly string path;
    long offset;
    byte[] anchor=new byte[0];
    readonly byte[] buf=new byte[65536];
    DateTime created;
    GameLogParser parser=new GameLogParser();
    public GameLogReader(string file){path=file;}
    public Row Read(bool replay){
        var events=new List<Row>();
        bool reset;
        using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
            var stamp=File.GetCreationTimeUtc(path);
            reset=created!=stamp||offset>stream.Length||offset==0;
            if(!reset&&anchor.Length>0){
                stream.Position=offset-anchor.Length;
                for(int i=0;i<anchor.Length;i++)if(stream.ReadByte()!=anchor[i]){reset=true;break;}
            }
            if(reset){parser=new GameLogParser();created=stamp;offset=0;anchor=new byte[0];}
            stream.Position=offset;
            long end=stream.Length;
            // Reading by complete lines avoids consuming an incomplete JSON or UTF-8 character.
            using(var partial=new MemoryStream()){
                while(stream.Position<end){
                    int got=stream.Read(buf,0,(int)Math.Min(buf.Length,end-stream.Position));
                    if(got==0)break;
                    int start=0;
                    for(int i=0;i<got;i++){
                        if(buf[i]!=10)continue;
                        partial.Write(buf,start,i-start);
                        int count=(int)partial.Length;
                        if(count<=1048576){
                            string line=Encoding.UTF8.GetString(partial.GetBuffer(),0,count).TrimEnd('\r');
                            var entry=parser.Parse(line,replay);
                            if(entry!=null)events.Add(entry);
                        }
                        partial.SetLength(0);
                        start=i+1;
                        offset=stream.Position-got+start;
                    }
                    partial.Write(buf,start,got-start);
                }
            }
            if(offset>0){
                anchor=new byte[(int)Math.Min(80L,offset)];
                stream.Position=offset-anchor.Length;
                if(stream.Read(anchor,0,anchor.Length)!=anchor.Length)offset=0;
            }
        }
        return new Row{{"reset",reset},{"events",events},{"status",replay?"review":"live"}};
    }
}

internal sealed partial class EvilEye {
    readonly Timer logTimer=new Timer{Interval=80};
    internal string logFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "Godot","app_userdata","Buckshot Roulette","logs","godot.log");
    int feedId;
    bool reading;
    GameLogReader reader;
    DateTime session,checkProcess;
    string lastState="";
    internal Func<DateTime> GameSession=CurrentSession;
    static DateTime CurrentSession(){
        DateTime result=DateTime.MinValue;
        foreach(var p in Process.GetProcessesByName("Buckshot Roulette")){
            using(p)try{result=p.StartTime.ToUniversalTime();}catch(InvalidOperationException){}catch(System.ComponentModel.Win32Exception){}
        }
        return result;
    }
    void SetupFeed(){
        logTimer.Tick+=delegate{PollLog(false);};
        FormClosed+=delegate{feedId++;logTimer.Stop();logTimer.Dispose();};
    }
    void ConfigureFeed(string mode){
        logTimer.Stop();feedId++;reading=false;reader=null;lastState="";
        session=checkProcess=DateTime.MinValue;
        if(mode=="off")return;
        if(mode=="live")logTimer.Start();
        PollLog(mode=="review");
    }
    async void PollLog(bool review){
        if(reading||IsDisposed)return;
        int request=feedId;
        reading=true;
        try{
            bool exiting=false;
            if(!review&&DateTime.UtcNow>=checkProcess){
                checkProcess=DateTime.UtcNow.AddMilliseconds(1100);
                var start=GameSession();
                if(start!=session){
                    exiting=start==DateTime.MinValue&&reader!=null;
                    session=start;
                    if(!exiting)reader=null;
                }
            }
            if(!review&&session==DateTime.MinValue&&!exiting){FeedStatus("waiting");return;}
            if(!File.Exists(logFile)||(!review&&!exiting&&File.GetLastWriteTimeUtc(logFile)<session.AddSeconds(-2))){
                FeedStatus(review?"missing":"starting");return;
            }
            if(reader==null)reader=new GameLogReader(logFile);
            var source=reader;
            var row=await Task.Run(()=>source.Read(review));
            if(request!=feedId||IsDisposed)return;
            if(exiting){reader=null;row["status"]="waiting";}
            string state=(string)row["status"];
            if(lastState==state&&!(bool)row["reset"]&&((List<Row>)row["events"]).Count==0)return;
            lastState=state;
            var payload=new JavaScriptSerializer{MaxJsonLength=32000000}.Serialize(row);
            SendUI("feed|"+payload);
        }catch(Exception){
            if(request==feedId&&!IsDisposed){reader=null;FeedStatus("error");}
        }finally{if(request==feedId)reading=false;}
    }
    void FeedStatus(string state){
        if(lastState==state)return;
        lastState=state;
        SendUI("feed|{\"status\":\""+state+"\",\"events\":[]}");
    }
}
