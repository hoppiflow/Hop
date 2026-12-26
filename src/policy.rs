#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

// Times in seconds. Zero disables proactive unloading.
#[no_mangle]
pub extern "C" fn delay(minutes:u32,loaded:u32)->u32 {
    if minutes==0 || loaded<=3 { return 0; }
    let base=minutes.min(1440)*60;
    match loaded { 30.. => base/3,20.. => base/2,10.. => base*3/4,_=>base }
}

#[no_mangle]
pub extern "C" fn eligible(flags:u32,age:u32,minutes:u32,loaded:u32,manual:bool)->bool {
    let timeout=delay(minutes,loaded);
    flags==0 && (manual || (timeout>0 && age>=timeout))
}

#[no_mangle]
pub extern "C" fn budget(loaded:u32,manual:bool)->u32 {
    if manual { loaded.saturating_sub(1) }
    else { loaded.saturating_sub(3).min(if loaded>=20 {5} else {3}) }
}


// A soft cap keeps the most recently used tabs warm. Excess tabs get a grace period.
#[no_mangle]
pub extern "C" fn excess(loaded:u32,cap:u32,minutes:u32)->u32 {
    if cap==0 || minutes==0 {return 0}
    loaded.saturating_sub(cap.max(3)).min(20)
}

#[no_mangle]
pub extern "C" fn grace(cap:u32)->u32 {
    if cap<=4 {60} else {90}
}
