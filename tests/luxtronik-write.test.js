import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { writeLuxParameterRaw } from '../server/luxtronik.js';

test('Luxtronik write sends command 3002 and checks the confirmed value', async () => {
  let seen = null;
  const server = net.createServer(socket => {
    let buf = Buffer.alloc(0);
    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length < 12) return;
      seen = { command: buf.readInt32BE(0), index: buf.readInt32BE(4), value: buf.readInt32BE(8) };
      const reply = Buffer.alloc(8);
      reply.writeInt32BE(3002, 0); reply.writeInt32BE(seen.value, 4);
      socket.end(reply);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const confirmed = await writeLuxParameterRaw({ host: '127.0.0.1', port, index: 697, value: 5 });
    assert.equal(confirmed, 5);
    assert.deepEqual(seen, { command: 3002, index: 697, value: 5 });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Luxtronik write rejects an invalid parameter', async () => {
  await assert.rejects(writeLuxParameterRaw({ host: '127.0.0.1', port: 1, index: -1, value: 5 }), /indeks/);
  await assert.rejects(writeLuxParameterRaw({ host: '127.0.0.1', port: 1, index: 697, value: 1.5 }), /väärtus/);
});
