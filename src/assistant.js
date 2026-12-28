"use strict";
(() => {
  if (document.documentURI !== "about:newtab" && document.documentURI !== "about:home" &&
      document.documentURI !== "chrome://browser/content/blanktab.html") return;
  const byId = id => document.getElementById(id);
  const chat = byId("hop-chat"), button = byId("ask-hop");
  if (!chat || !button) return;
  const input = byId("hop-query"), log = byId("hop-log");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let timer, eyes;
  function svg(tag, parent, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    parent.append(node);
    return node;
  }
  function drawEyes(){
    const root=byId("hop-eyes");
    const result=[];
    // Coordinates in the original 1024 x 1536 art. The television is untouched.
    const sockets=[
      [344,74,77,14,-39],[511,29,67,16,-3],[672,76,67,13,39],
      [315,177,53,12,-46],[723,179,51,12,48],
      [333,456,45,15,-6],[327,556,42,13,-21],[695,543,35,15,-4],[685,676,23,12,5],
      [599,789,28,12,-3],[443,839,29,12,-5],[490,921,18,8,-2],[596,915,25,13,-7],
      [468,1063,26,12,-5],[546,1113,20,10,7],[471,1159,20,9,-18]
    ];
    for(const [x,y,w,h,angle] of sockets){
      const g=svg("g",root,{transform:"translate("+x+" "+y+") rotate("+angle+")"});
      svg("path",g,{d:"M-"+w+" 0 Q0 "+(-h*2)+" "+w+" 0 Q0 "+(h*2)+" -"+w+" 0",fill:"#d5bcb9"});
      const pupil=svg("g",g,{class:"iris"});
      const rx=w*.38,ry=h*.86;
      svg("ellipse",pupil,{rx,ry,fill:"#282022"});
      svg("ellipse",pupil,{rx:rx*.57,ry:ry*.79,fill:"#0f0c10"});
      svg("circle",pupil,{cx:rx*.29,cy:-ry*.4,r:Math.max(.7,h*.115),fill:"#ede4dc",opacity:.78});
      result.push({pupil,dx:w*.4,dy:h*.22,next:0});
    }
    for(const [x,y,a] of [[332,284,-23],[696,292,23]]){
      const g=svg("g",root,{transform:"translate("+x+" "+y+") rotate("+a+")"});
      svg("ellipse",g,{rx:19,ry:13,fill:"#0a080b"});
      const pupil=svg("g",g,{class:"iris"});
      for(const cx of [-10,10])svg("ellipse",pupil,{cx,rx:2.1,ry:5.7,fill:"#eddfdf"});
      result.push({pupil,dx:5,dy:4,next:0});
    }
    return result;
  }
  function look(){
    clearTimeout(timer);
    if(!eyes || chat.hidden || document.hidden || reduced.matches)return;
    const now=performance.now();
    for(const eye of eyes){
      if(now<eye.next)continue;
      const a=Math.random()*Math.PI*2;
      eye.pupil.setAttribute("transform","translate("+(Math.cos(a)*eye.dx)+" "+(Math.sin(a)*eye.dy)+")");
      eye.next=now+320+Math.random()*1900;
    }
    timer=setTimeout(look,190);
  }
  button.addEventListener("click",()=>{
    if(!eyes){
      byId("hop-figure").src="chrome://branding/content/hop-assistant.png";
      eyes=drawEyes();
    }
    chat.hidden=false;
    send("status");
    button.hidden=true;
    button.setAttribute("aria-expanded","true");
    document.body.classList.add("with-hoppy");
    input.focus();
    look();
  });
  function close(){
    clearTimeout(timer);
    chat.hidden=true;
    send("reset");
    pending=false;input.disabled=false;input.value="";last="";
    display("Что хочешь узнать?");
    document.body.classList.remove("with-hoppy");
    button.hidden=false;
    button.setAttribute("aria-expanded","false");
    button.focus();
  }
  byId("hop-close").addEventListener("click",close);
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape" && !chat.hidden && !event.isComposing){event.preventDefault();close()}
  });
  document.addEventListener("visibilitychange",look);
  reduced.addEventListener("change",look);
  window.addEventListener("pagehide",()=>clearTimeout(timer));
  window.addEventListener("pageshow",look);
  function reply(text){
    const q=text.toLowerCase().replaceAll("ё","е").replace(/[?!]+$/g,"").trim();
    const calc=q.replace(/^(сколько( будет)?|посчитай|вычисли)\s*/,"").replaceAll(",",".")
      .match(/^(-?\d+(?:\.\d+)?)\s*([+*/×÷х−-])\s*(-?\d+(?:\.\d+)?)\s*=?$/);
    if(calc){
      const a=Number(calc[1]),b=Number(calc[3]),op=calc[2];
      if("/÷".includes(op)&&!b)return "На ноль делить нельзя.";
      const n=op==="+"?a+b:"−-".includes(op)?a-b:"/÷".includes(op)?a/b:a*b;
      return Number.isFinite(n)?"Получается "+Number(n.toPrecision(14)).toLocaleString("ru-RU",{maximumSignificantDigits:14}):"Слишком большое число.";
    }
    if(/кто ты|как тебя|твое имя|ты кто|хоппи|что умеешь/.test(q))return "Я Хоппи-чан, помощница Hop. Отвечаю на вопросы о браузере, знаю дату и время и решаю простые примеры. Работаю без интернета.";
    if(/вклад.*слев|слева|вертикал|горизонтал|вклад.*сбоку/.test(q))return "Нажми на медведя Hop в верхней панели и включи «Вкладки слева». Сними галочку, чтобы вернуть их наверх.";
    if(/восстанов.*вклад|закрыт.*вклад|вернуть вклад|случайно закрыл/.test(q))return "Нажми Ctrl + Shift + T. Повторное нажатие вернёт ещё одну закрытую вкладку.";
    if(/в фоне|фонов/.test(q))return "Нажми правой кнопкой на вкладку сайта и выбери «Загружать в фоне». Перед отключением сохрани несохранённые данные.";
    if(/памят|оператив|озу|ram|выгруз|тормоз/.test(q))return "Открой меню медведя Hop. Выбери лимит 4 или 8 вкладок и время до выгрузки. Для немедленной очистки нажми «Выгрузить фоновые вкладки». Сначала сохрани формы.";
    if(/заклад/.test(q))return "Ctrl + D добавит страницу в закладки, Ctrl + B откроет их на боковой панели.";
    if(/истор|кеш|кэш|куки/.test(q))return "Ctrl + H открывает историю. Ctrl + Shift + Delete позволяет выбрать данные и период для очистки.";
    if(/скача|загрузк|загруженн/.test(q))return "Открой список загрузок через Ctrl + J. Значок папки рядом с файлом покажет его на диске.";
    if(/приват|инкогнито/.test(q))return "Ctrl + Shift + P откроет приватное окно. После закрытия всех таких окон история сеанса не сохранится, но сайты и провайдер могут видеть подключения.";
    if(/тем[ауые]|темн|светл|оформлен/.test(q))return "В меню Hop открой «Оформление» и выбери «Светлое», «Тёмное» или «Система».";
    if(/парол/.test(q))return "Введи about:logins в адресную строку. Не присылай мне пароли и коды подтверждения.";
    if(/расшир|дополнен/.test(q))return "Ctrl + Shift + A откроет управление расширениями и темами.";
    if(/настрой/.test(q))return "Нажми на медведя и выбери «Все настройки Hop» или открой about:preferences.";
    if(/масштаб|увелич|уменьш/.test(q))return "Ctrl и плюс увеличат масштаб, Ctrl и минус уменьшат. Ctrl + 0 вернёт исходный размер.";
    if(/поиск|найти|адрес/.test(q))return "Ctrl + L переводит курсор в адресную строку. Для поиска по текущей странице нажми Ctrl + F.";
    if(/вклад/.test(q))return "Ctrl + T создаёт вкладку, Ctrl + W закрывает текущую, Ctrl + Tab переключает вкладки. Можешь спросить и про вкладки слева.";
    if(/врем|который час|часов/.test(q))return "Сейчас "+new Date().toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})+" по часам компьютера.";
    if(/дат[ауы]|сегодня|день недели|число/.test(q))return new Date().toLocaleDateString("ru-RU",{dateStyle:"full"});
    if(/столиц/.test(q)){
      for(const [country,city] of Object.entries({росси:"Москва",франци:"Париж",япони:"Токио",германи:"Берлин",италии:"Рим",сша:"Вашингтон",кита:"Пекин",казахстан:"Астана",великобритани:"Лондон"}))
        if(q.includes(country))return city+".";
    }
    if(/что такое (hop|хоп|браузер)/.test(q))return "Hop — браузер на движке Gecko. Он умеет выгружать неактивные вкладки для экономии памяти.";
    if(/спасибо|благодар/.test(q))return "Пожалуйста! Рада помочь.";
    if(/привет|здравств|хай|как дела|hello|^ку$/.test(q))return "Привет! Я Хоппи-чан. Что подсказать?";
    return "Пока я этого не знаю. Спроси про Hop, дату, время или напиши пример вроде 48 / 6.";
  }
  let seq=0,mode="offline",pending=false,last="";
  const label=chat.querySelector("small");
  const key=document.createElement("button");
  key.type="button";key.id="hop-groq-key";
  label.after(key);
  input.maxLength=2000;
  function showMode(state,provider){
    mode=state;
    key.hidden=state==="private"||state==="blocked";
    key.textContent="Настройки ИИ";
    label.textContent=({private:"Приватно · офлайн",online:provider||"ИИ подключён",limit:"Лимит API",denied:"Нет доступа"})[state]||"Офлайн";
  }
  showMode("offline");
  function send(name,q){
    document.dispatchEvent(new CustomEvent("HopQuestion",{bubbles:true,detail:JSON.stringify({name,q,id:++seq})}));
  }
  function display(text){
    const line=document.createElement("p");
    line.textContent=text;
    log.replaceChildren(line);
    log.scrollTop=0;
  }
  const notices={
    limit:"У меня закончился доступный лимит провайдера. Подожди немного или введи свой ключ через кнопку рядом с моим именем. Пока отвечаю офлайн.",
    denied:"Провайдер отклонил запрос. Проверь доступ или замени API-ключ в настройках Hop.",
    locked:"Не удалось открыть хранилище ключей. Пока отвечаю офлайн.",
    error:"Не получилось связаться с ИИ. Проверь адрес, модель и формат API.",
    busy:"Я ещё отвечаю на другой вопрос. Попробуй через минуту.",
    secret:"Не отправляй ключ в чат. Используй кнопку «Настройки ИИ»."
  };
  document.addEventListener("HopAnswer",event=>{
    let result;
    try{result=JSON.parse(event.detail)}catch{return}
    if(chat.hidden||!result||result.state==="reset"||(result.id!==seq&&result.id!==0))return;
    if(result.id===0&&pending){seq++;pending=false;last="";}
    const asked=pending;
    pending=false;
    input.disabled=false;
    showMode(result.state,result.provider);
    if(result.answer)display(result.answer);
    else if(notices[result.state])display(notices[result.state]+(asked&&result.state!=="secret"?"\n\n"+reply(last):""));
    else if(asked)display(reply(last));
    else if(result.state==="offline")display("Я отвечаю офлайн. Для свободного диалога подключи свой ИИ через кнопку «Настройки ИИ».");
    else if(result.state==="online")display("Я на связи! Вопросы и недавние реплики этого чата отправляются выбранному провайдеру.");
    if(asked||result.id===0)input.focus();
  });
  function ask(value){
    const q=value.trim();
    if(!q||pending)return;
    byId("hop-examples").hidden=true;
    input.value="";
    last=q;
    if(/gsk_[\w-]{20,}/.test(q)){last="";display(notices.secret);return}
    if(mode==="private"||mode==="blocked"||mode==="offline"){
      const local=reply(q);
      display(local+(mode==="offline"&&local.startsWith("Пока")?"\nДля других вопросов подключи свой ИИ.":""));
      input.focus();
      return;
    }
    pending=true;
    input.disabled=true;
    display("Думаю…");
    send("ask",q);
    const id=seq;
    setTimeout(()=>{
      if(seq===id&&pending){
        send("reset");pending=false;input.disabled=false;display(notices.error);input.focus();
      }
    },42000);
  }

  byId("hop-question").addEventListener("submit",e=>{e.preventDefault();ask(input.value)});
  byId("hop-examples").addEventListener("click",e=>{if(e.target.localName==="button")ask(e.target.textContent)});
})();
