const $=id=>document.getElementById(id);
let pending=false;
async function update(){
  try{
    const state=await fetch('/status').then(r=>r.json());
    $('message').textContent=state.message;
    $('updated').textContent=(state.busy?'Checking…  ':'')+(state.updated?'Last checked '+state.updated:'');
    $('rows').replaceChildren(...state.rows.map(item=>{
      const card=document.createElement('article'),name=document.createElement('b'),note=document.createElement('div');
      card.className=item.ok?'ok':'';
      name.textContent=item.name;note.textContent=item.note;
      card.append(name,note);return card;
    }));
  }catch{$('message').textContent='Control panel offline';$('updated').textContent='Run Start CampusConnect.bat';$('rows').replaceChildren()}
}
for(const button of document.querySelectorAll('button')){
  button.onclick=async()=>{
    if(pending)return;
    pending=true;
    document.querySelectorAll('button').forEach(b=>b.disabled=true);
    $('error').textContent='';
    try{
      const reply=await fetch('/'+button.dataset.action,{method:'POST',headers:{'X-Campus-Control':document.querySelector('meta[name=control]').content}});
      if(!reply.ok)$('error').textContent=(await reply.json()).error||'Reload this page and retry.';
    }catch{$('error').textContent='Cannot reach the launcher.'}
    finally{pending=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);await update()}
  };
}
update();setInterval(update,2500);
