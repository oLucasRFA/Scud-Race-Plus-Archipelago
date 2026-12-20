'use strict';
// Cemuhook UDP v1001. Keep the socket in the main process on loopback.
const dgram = require('node:dgram');
const { randomBytes } = require('node:crypto');

function crc(bytes) {
  let n = -1;
  for (let i = 0; i < bytes.length; i++) {
    if (i < 8 || i >= 12) n ^= bytes[i];
    for (let j = 0; j < 8; j++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  }
  return ~n >>> 0;
}
function subscribe(slot) {
  const b = Buffer.alloc(28);
  b.write('DSUC');
  b.writeUInt16LE(1001, 4);
  b.writeUInt16LE(12, 6);
  randomBytes(4).copy(b, 12);
  b.writeUInt32LE(0x100002, 16);
  b[20] = 1;
  b[21] = slot;
  b.writeUInt32LE(crc(b), 8);
  return b;
}
function decode(b, slot) {
  if (b.length !== 100 || b.toString('ascii', 0, 4) !== 'DSUS' ||
      b.readUInt16LE(4) !== 1001 || b.readUInt16LE(6) !== 84 ||
      b.readUInt32LE(16) !== 0x100002 || b[20] !== slot || b[21] !== 2 ||
      b.readUInt32LE(8) !== crc(b)) return;
  const sample = [76, 80, 84, 88, 92, 96].map(offset => b.readFloatLE(offset));
  if (sample.every(Number.isFinite)) return sample;
}
function listen(slot, receive) {
  const socket = dgram.createSocket('udp4');
  const packet = subscribe(slot);
  const poll = () => socket.send(packet, 26760, '127.0.0.1');
  socket.on('error', () => {}); // Retry on the next subscription.
  socket.on('message', (b, from) => {
    if (from.address !== '127.0.0.1' || from.port !== 26760) return;
    const sample = decode(b, slot);
    if (sample) receive(sample);
  });
  socket.bind(0, '127.0.0.1', poll);
  const timer = setInterval(poll, 1000);
  return () => { clearInterval(timer); socket.close(); };
}
module.exports = { crc, subscribe, decode, listen };
