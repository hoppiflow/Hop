export class HopGroqChild extends JSWindowActorChild {
  receiveMessage({name,data}){
    if(name==="changed"&&this.document)this.document.dispatchEvent(new this.contentWindow.CustomEvent("HopAnswer",
      {detail:JSON.stringify({id:0,state:data?"online":"offline"})}));
  }
  async handleEvent(event){
    const doc=this.document;
    if(!doc||!doc.getElementById("hop-chat"))return;
    let message;
    if(event.type==="click"){
      if(!event.isTrusted||event.target.id!=="hop-groq-key")return;
      message={name:"settings",id:0};
    }else{
      if(event.target!==doc||typeof event.detail!=="string"||event.detail.length>6000)return;
      try{message=JSON.parse(event.detail)}catch{return}
      if(!["status","ask","reset"].includes(message?.name))return;
    }
    let result;
    try{result=await this.sendQuery(message.name,message.q)}
    catch{result={state:"error"}}
    if(this.document===doc){
      doc.dispatchEvent(new this.contentWindow.CustomEvent("HopAnswer",
        {detail:JSON.stringify({...result,id:message.id})}));
    }
  }
}
