#![windows_subsystem = "windows"]
use std::{env,fs,io,path::Path,process::Command};

fn launch(root:&Path)->io::Result<()> {
    let dir=root.join("native");
    let profile=root.join("profile-native");
    let temp=root.join("work").join("temp");
    fs::create_dir_all(&profile)?;
    fs::create_dir_all(&temp)?;
    let ini=fs::read_to_string(dir.join("application.ini"))?;
    if !ini.lines().any(|s|s=="Version=162.0.2") {
        return Err(io::Error::other("Gecko updated. Review and rebuild Hop before launching."));
    }
    let browser=Command::new(dir.join("firefox.exe"))
        .current_dir(dir)
        .env("TEMP",&temp).env("TMP",&temp)
        .env_remove("MOZ_REMOTE_ALLOW_SYSTEM_ACCESS")
        .env_remove("MOZ_MARIONETTE")
        .env_remove("MOZ_DISABLE_CONTENT_SANDBOX")
        .env_remove("MOZ_DISABLE_GPU_SANDBOX")
        .env_remove("MOZ_DISABLE_RDD_SANDBOX")
        .args(["-no-remote","-profile"]).arg(profile)
        .spawn()?;
    // Only the configured development installation has an authenticated update client.
    let check=root.join("work/update-status.txt");
    let due=fs::metadata(check).and_then(|m|m.modified()).ok()
        .and_then(|t|t.elapsed().ok()).map_or(true,|t|t.as_secs()>=86400);
    if due && root==Path::new(r"D:\Hop") && root.join("work/updates.enabled").is_file() {
        use std::os::windows::process::CommandExt;
        let _=Command::new(root.join("work/update-runtime/Scripts/python.exe"))
            .creation_flags(0x08000000).args(["-I","-B"]).arg(root.join("src/update.py"))
            .arg(browser.id().to_string()).current_dir(root).spawn();
    }
    Ok(())
}
fn main(){
    let exe=env::current_exe().unwrap();
    let root=exe.parent().unwrap();
    if let Err(e)=launch(root){
        let log=root.join("launch-error.txt");
        let _=fs::write(&log,e.to_string());
        let _=Command::new(r"C:\Windows\System32\notepad.exe").arg(log).spawn();
    }
}
