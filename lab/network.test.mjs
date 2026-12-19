import test from 'node:test';
import assert from 'node:assert/strict';
import {usbPair,mapping,registrations} from './network.mjs';
const adapter={IPAddress:"10.246.6.69",PrefixLength:24};
const lines="3: wlan0    inet 192.168.0.38/24 scope global\n37: usb0    inet 10.246.6.250/24 brd 10.246.6.255";
test("USB requires an unambiguous matching private subnet",()=>{
  assert.deepEqual(usbPair([adapter],lines),{pc:adapter.IPAddress,phone:"10.246.6.250"});
  assert.equal(usbPair([adapter,adapter],lines),null);
  assert.equal(usbPair([adapter],lines.replace("usb0","wlan1")),null);
  assert.equal(usbPair([adapter],lines.replace("6.250","7.250")),null);
  assert.equal(usbPair([{IPAddress:'8.8.8.8',PrefixLength:24}],"1: usb0 inet 8.8.8.9/24"),null);
});
test("existing USB mappings and stale registrations",()=>{
  assert.equal(mapping("UsbFfs tcp:3000 tcp:3000"),"ok");
  assert.equal(mapping("UsbFfs tcp:3000 tcp:8888"),"conflict");
  assert.equal(mapping("UsbFfs tcp:9090 tcp:3000"),"missing");
  assert.deepEqual(registrations(" Contact: 1001/sip:1001@pc Unavail nan\n Contact: 2001/sip:2001@pc Avail 33"),["2001"]);
});
