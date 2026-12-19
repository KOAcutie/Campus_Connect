import {isIPv4} from 'node:net';
const address = s => s.split('.').reduce((n,b)=>n*256+Number(b),0);
export const privateIp = ip => isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
export function usbPair(adapters, lines){
  const matches=[];
  for(const line of lines.split(/\r?\n/)){
    const m=line.match(/^\d+:\s+(?:usb|rndis|ncm)\d+(?:@\S+)?\s+inet\s+([\d.]+)\/(\d+)/);
    if(!m || !privateIp(m[1]))continue;
    for(const {IPAddress:pc,PrefixLength:prefix} of adapters){
      if(!privateIp(pc) || prefix<8 || prefix>30 || prefix!==Number(m[2]) || pc===m[1])continue;
      if((address(pc) >>> (32-prefix))===(address(m[1]) >>> (32-prefix)))matches.push({pc,phone:m[1]});
    }
  }
  return matches.length===1?matches[0]:null;
}
export function mapping(lines){
  const found=lines.split(/\r?\n/).map(x=>x.trim().split(/\s+/)).find(cols=>cols.at(-2)==='tcp:3000');
  return !found?'missing':found.at(-1)==='tcp:3000'?'ok':'conflict';
}
export function registrations(lines){
  return lines.split(/\r?\n/).flatMap(line=>{
    const m=line.match(/Contact:\s+(\d{4})\/sip:.*\sAvail\s/);
    return m?[m[1]]:[];
  });
}
