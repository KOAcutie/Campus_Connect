import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,existsSync,unlinkSync,renameSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {usbPair,mapping,registrations,privateIp} from './network.mjs';

process.chdir(resolve(import.meta.dirname,'..'));
const host='127.0.0.1', origin='http://127.0.0.1:3177', key=randomUUID();
const api='http://127.0.0.1:3000', route='backend/data/usb-route.json';
const wsl=['-d','CampusConnect','--'];
const run=async(exe,...args)=>(await promisify(execFile)(exe,args,{timeout:exe==='powershell.exe'?60000:15000,windowsHide:true})).stdout.trim();
const adb=(...args)=>run('adb.exe','-d',...args);
const pbx=command=>run('wsl.exe',...wsl,'asterisk','-rx',command);
const ps=(script,...args)=>run('powershell.exe','-NoProfile','-NonInteractive','-File',resolve('lab',script),...args);
const alive=p=>!!p?.pid && p.exitCode===null && !p.signalCode && !p.killed;
function launch(exe,args,cwd='.',env=process.env){
  const child=spawn(exe,args,{cwd,env,windowsHide:true,stdio:['ignore','pipe','ignore']});
  child.stdout.resume();
  child.on('error',err=>console.error('Start failed',err.code));
  return child;
}
let relay,backend,asterisk,ownedTunnel,device,deadline=0,revision,allowAttempted=false;
let enabled=false,busy=false,shutdown=false,lastApi=0,lastPbx=0,lastRelay=0;
let state={rows:[],message:'Checking this PC'};
function withdraw(){
  if(revision && existsSync(route))unlinkSync(route);
  revision=null;
}
function endRelay(){
  withdraw();
  if(alive(relay))relay.kill();
  relay=null;
}
function setRoute(ip){
  if(revision)return;
  const id=randomUUID();
  writeFileSync(route+'.tmp',JSON.stringify({ip,revision:id,until:deadline}));
  renameSync(route+'.tmp',route);
  revision=id;
}
async function health(){
  try{
    const res=await fetch(api+'/api/health',{signal:AbortSignal.timeout(3500),redirect:'error',headers:{connection:'close'}});
    if(!alive(backend))return 'Port 3000 occupied outside launcher';
    return res.ok && (await res.json()).ok===1?'Online':'Check database';
  }catch(e){return e.cause?.code==='ECONNREFUSED'?'Offline':'No response'}
}
async function ensureBackend(){
  let status=await health();
  if(status==='Offline' && !alive(backend) && Date.now()-lastApi>20000){
    if(!existsSync('backend/.next/BUILD_ID') || !existsSync('backend/data/mobile.sqlite'))return 'Follow first-time setup';
    lastApi=Date.now();
    if(existsSync(route))unlinkSync(route);
    revision=null;
    backend=launch(process.execPath,['node_modules/next/dist/bin/next','start','-H',host,'-p','3000'],'backend',
      {...process.env,CAMPUS_DB:'data/mobile.sqlite',CAMPUS_USB_MANAGED:'1',CAMPUS_CDR_SYNC:'1'});
    for(let i=0;i<12 && alive(backend);i++){
      await wait(500);status=await health();if(status==='Online')break;
    }
  }
  return status;
}
async function discover(){
  if(process.env.CAMPUS_BACKEND_ONLY==='1')return {};
  const serial=await adb('get-serialno').catch(()=>'');
  if(!serial || serial==='unknown')return {};
  if(device && serial!==device)return {different:true};
  device=serial;
  const [network,reverse,perms]=await Promise.all([
    adb('shell','ip','-o','-4','addr','show','scope','global').catch(()=>''),
    adb('reverse','--list').catch(()=>null),
    adb('shell','dumpsys','package','edu.campus.connect').catch(()=>'')
  ]);
  return {serial,network,tunnel:reverse===null?'unknown':mapping(reverse),
    mic:perms.includes('RECORD_AUDIO: granted=true'),alerts:perms.includes('POST_NOTIFICATIONS: granted=true')};
}
async function check(){
  const rows=[];
  const row=(name,ok,note)=>rows.push({name,ok:!!ok,note});
  const [phone,net,status,contacts,guest]=await Promise.all([discover(),
    ps('usb.ps1',String(relay?.pid||0)).then(JSON.parse).catch(()=>({adapters:[],unavailable:true})),
    ensureBackend(),pbx('pjsip show contacts').catch(()=>''),run('wsl.exe',...wsl,'hostname','-I').catch(()=>'')]);
  const ip=guest.split(/\s+/)[0];
  const online=contacts.includes('Objects found:') && privateIp(ip);
  if(!online && privateIp(ip) && !alive(asterisk) && Date.now()-lastPbx>30000 &&
    !(await pbx('core show uptime').catch(()=>''))){
    lastPbx=Date.now();
    asterisk=launch('wsl.exe',['-d','CampusConnect','-u','root','--','bash','pbx/start.sh']);
  }
  const ok=status==='Online';
  row('Next.js API',ok,status);
  row('SQLite',ok,ok?'Mobile database responded':'Waiting for managed API');
  row('Asterisk',online,online?ip+(alive(asterisk)?' · managed':' · existing'):'Check WSL CampusConnect');
  row('Android device',phone.serial,phone.different?'Different device. Stop and start to switch.':phone.serial?'Authorized USB':'Connect one phone and allow debugging');
  const detected=usbPair(net.adapters,phone.network||'');
  row('USB tethering',detected,detected?detected.pc+' → '+detected.phone:
    net.unavailable?'Windows adapter check timed out. Retrying…':'Enable USB tethering');
  if(phone.tunnel==='missing' && ok){
    try{await adb('reverse','--no-rebind','tcp:3000','tcp:3000');ownedTunnel=device;phone.tunnel='ok'}catch{}
  }
  row('API tunnel',phone.tunnel==='ok',phone.tunnel==='conflict'?'Port already mapped elsewhere':phone.tunnel==='ok'?'TCP 3000':'Waiting for USB');
  if(!deadline && detected && online && ok)deadline=Date.now()+3600000;
  const expires=deadline && Date.now()>=deadline;
  const target=detected && [detected.pc,detected.phone,ip].join('/');
  // A slow Windows adapter query alone does not mean the USB cable was removed.
  // Only retain a previously verified phone on the same address until the next check.
  const pending=net.unavailable && relay && phone.serial && phone.network?.split(/\r?\n/).some(
    line=>/^\d+:\s+(?:usb|rndis|ncm)\d+/.test(line) && line.includes('inet '+relay.target.split('/')[1]+'/')
  ) && ip===relay.target.split('/')[2];
  if(relay && (!alive(relay)||expires||!phone.serial||(!pending && (!detected||relay.target!==target))))endRelay();
  if(!relay && detected && ok && online && !expires && Date.now()-lastRelay>15000){
    lastRelay=Date.now();allowAttempted=false;
    const child=relay=launch(process.execPath,['pbx/relay.mjs',detected.pc,detected.phone,String(deadline)]);
    child.target=target;
    child.stdout.on('data',data=>{if(data.toString().includes('Lab SIP'))child.bound=true});
    for(let i=0;i<24 && alive(child) && !child.bound;i++)await wait(250);
    net.allowed=false;
  }
  const bound=alive(relay)&&relay.bound;
  if(bound && !net.allowed && !allowAttempted){
    allowAttempted=true;
    ps('firewall.ps1',String(relay.pid)).catch(()=>{});
  }
  if(bound && net.allowed && online)setRoute(detected.pc);
  else if(!pending || !bound || !online)withdraw();
  const until=deadline?new Date(deadline).toLocaleTimeString():'';
  row('Voice relay',bound,expires?'Hour ended. Start a new session.':bound?'UDP · until '+until:'Waiting for local network');
  row('USB firewall',bound && net.allowed,bound && net.allowed?'Phone only':bound?'Approve Windows prompt or retry':'Waiting for relay');
  row('Microphone',phone.mic,phone.mic?'Allowed':'Allow microphone on Android');
  row('Incoming alerts',phone.alerts,phone.alerts?'Allowed':'Enable alerts in Profile');
  const registered=registrations(contacts);
  const mobile=contacts.split(/\r?\n/).find(line=>/Contact:\s+\d{4}\/sip:.*:15060\b.*\sAvail\s/.test(line))?.match(/Contact:\s+(\d+)/)?.[1];
  row('Android SIP',mobile && revision,mobile && revision?'Registered · '+mobile:'Sign in or reconnect voice');
  row('Windows SIP',registered.includes('2001'),registered.includes('2001')?'Registered · 2001':'Set Linphone 2001 to '+(ip||'the guest IP'));
  const ready=rows.every(r=>r.ok);
  state={rows,ready,message:ready?'Ready for a live test':'Check the highlighted items',updated:new Date().toLocaleTimeString()};
}
async function stop(){
  const counts=await pbx('core show channels count').catch(()=>'');
  if(counts && !/^0 active channels/m.test(counts))throw Error('End active calls first.');
  enabled=false;
  endRelay();
  if(ownedTunnel && await adb('get-serialno').catch(()=>'')===ownedTunnel &&
     mapping(await adb('reverse','--list').catch(()=>''))==='ok')
    await adb('reverse','--remove','tcp:3000');
  if(alive(backend)){
    const exited=new Promise(resolve=>backend.once('exit',resolve));
    backend.kill();
    await Promise.race([exited,wait(3500)]);
    for(let i=0;i<12 && await health()!=='Offline';i++)await wait(250);
  }
  if(alive(asterisk)){
    await pbx('core stop gracefully');
    for(let i=0;i<20 && alive(asterisk);i++)await wait(250);
  }
  ownedTunnel=device=undefined;
  lastRelay=lastApi=lastPbx=0;
  state={rows:[],message:'Managed services stopped. Existing services left running.'};
}
async function act(action){
  if(busy)throw Error('Check in progress. Retry shortly.');
  busy=true;
  try{
    if(['stop','quit','restart'].includes(action))await stop();
    if(action==='quit')shutdown=true;
    if(action==='restart'||action==='start'){
      if(!enabled && action==='start')deadline=0;
      if(deadline && Date.now()>=deadline)deadline=0;
      enabled=true;
    }
    if(action==='retry')allowAttempted=false;
    if(enabled)await check();
  }finally{busy=false}
}
const tokenHeader='x-campus-control';
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('X-Content-Type-Options','nosniff');
  function send(code,body,type='application/json'){
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});res.end(body);
  }
  if(req.headers.host!=='127.0.0.1:3177' || (req.headers.origin && req.headers.origin!==origin))return send(403,'{}');
  const path=req.url;
  if(req.method==='GET'){
    if(path==='/')return send(200,readFileSync('lab/panel.html','utf8').replace('TOKEN_VALUE',key),'text/html');
    if(path==='/panel.js')return send(200,readFileSync('lab/panel.js'),'application/javascript');
    if(path==='/style.css')return send(200,readFileSync('lab/style.css'),'text/css');
    if(path==='/status')return send(200,JSON.stringify({...state,busy,enabled}));
  }
  if(req.method!=='POST' || req.headers[tokenHeader]!==key || !/^\/(start|stop|restart|retry|quit)$/.test(path))return send(403,'{}');
  try{await act(path.slice(1));send(200,'{"ok":true}')}
  catch(e){send(409,JSON.stringify({error:e.message}))}
  if(shutdown){server.close();setTimeout(()=>process.exit(0),700)}
});
const action=process.argv[2];
if(action==='serve'){
  server.on('error',()=>process.exit(1));
  server.listen(3177,host);
  setInterval(async()=>{
    if(enabled && !busy)try{await act('refresh')}catch{state={rows:[],message:'Refresh failed. Check USB and service permissions.'}}
  },15000);
}else{
  const panel=()=>fetch(origin,{signal:AbortSignal.timeout(3000)}).then(r=>r.text());
  let html=await panel().catch(()=>null);
  if(!html && action==='start'){
    const child=spawn(process.execPath,[import.meta.filename,'serve'],{detached:true,windowsHide:true,stdio:'ignore'});
    child.unref();
    for(let i=0;!html && i<15;i++){await wait(300);html=await panel().catch(()=>null)}
  }
  if(!html && action==='quit'){console.log('No active launcher.');process.exit(0)}
  const token=html?.match(/name="control" content="([a-f0-9-]+)"/)?.[1];
  if(!token)throw Error('CampusConnect control panel unavailable on 3177.');
  if(action==='status')console.log(await (await fetch(origin+'/status')).text());
  else {
    for(let i=0;i<30;i++){
      const result=await fetch(origin+'/'+action,{method:'POST',headers:{[tokenHeader]:token}}).then(r=>r.json());
      if(result.ok){console.log('CampusConnect '+action+' complete.');break}
      if(!result.error?.startsWith('Check in progress') || i===29)throw Error(result.error);
      await wait(1000);
    }
  }
}
