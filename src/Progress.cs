using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Runtime.InteropServices;
class Status : Form {
 [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx([In,Out] ulong[] buf);
 static string root=@"D:\Hop\work\";
 Label title,stats,task,clock;
 Timer timer=new Timer();
 Label Row(int top,int size,int height){
  Label l=new Label{Top=top,Left=20,Width=510,Height=height,AutoEllipsis=true,Font=new Font("Segoe UI",size),Anchor=AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Top};
  Controls.Add(l);return l;
 }
 static int Count(string name){var all=Process.GetProcessesByName(name);foreach(var p in all)p.Dispose();return all.Length;}
 void Tick(object sender,EventArgs e){
  try{
   var stem=File.Exists(root+"v4-package.log")?"v4-package":File.Exists(root+"v4-build.log")?"v4-build":"compile"; var f=new FileInfo(root+stem+".log");
   string status=root+stem+".status";
   bool done=File.Exists(status);
   var now=DateTime.Now;
   title.Text="Hop   /   "+(!done?(stem=="v4-package"?"Упаковка Hop":"Сборка Hop"):File.ReadAllText(status).Trim()=="0"?"Сборка завершена":"Ошибка сборки");
   ulong[] b=new ulong[8];b[0]=64;GlobalMemoryStatusEx(b);
   stats.Text=String.Format("Rust   {0}       ·       Clang   {1}       ·       Свободно   {2} МиБ",Count("rustc"),Count("clang")+Count("clang-cl"),b[2]/1048576);
   using(var fs=new FileStream(f.FullName,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
    fs.Position=Math.Max(0,fs.Length-4096);
    using(var reader=new StreamReader(fs)){
     string line,last="";while((line=reader.ReadLine())!=null)if(line.Trim().Length>0)last=line.Trim();
     task.Text=last;
    }
   }
   clock.Text=String.Format("Прошло   {0:hh\\:mm\\:ss}      ·      Запись в журнале   {1:HH:mm:ss}\r\nОбновление каждые 2 с      ·      Сейчас   {2:HH:mm:ss}",(done?f.LastWriteTime:now)-f.CreationTime,f.LastWriteTime,now);
  }catch(Exception ex){task.Text=ex.Message;}
 }
 Status(){
  Text="Hop  /  Прогресс";BackColor=Color.FromArgb(34,35,38);ForeColor=Color.FromArgb(230,231,232);
  ClientSize=new Size(550,250);StartPosition=FormStartPosition.CenterScreen;
  title=Row(12,17,40);task=Row(59,11,70);stats=Row(136,11,34);clock=Row(180,10,60);
  timer.Interval=2000;timer.Tick+=Tick;timer.Start();Tick(null,null);
 }
 [STAThread] static void Main(){Application.EnableVisualStyles();Application.Run(new Status());}
}

