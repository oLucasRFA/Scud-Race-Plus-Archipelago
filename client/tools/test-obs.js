'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
(async () => {
  const server = http.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  server.on('request', require('../src/obs')(origin, (res, code, body) => res.writeHead(code).end(body)));
  const url = origin + '/obs.json';
  const put = (body, source = origin) => fetch(url, {method:'PUT', headers:{origin:source, 'X-ScudAP':'1'}, body:JSON.stringify(body)});
  try {
    const data = {course:'Expert',car:'Porsche',race:'P2',checks:'3/5',goal:'Podium'};
    assert.equal(await (await fetch(url)).json(), null);
    assert.equal((await put(data, 'https://example.org')).status, 403);
    assert.equal((await put({})).status, 400);
    assert.equal((await put('x'.repeat(4096))).status, 413);
    assert.equal((await put({...data,password:'private'})).status, 204);
    assert.deepEqual(await (await fetch(url)).json(), data);
    assert.equal((await put(null)).status, 204);
    assert.equal(await (await fetch(url)).json(), null);
    console.log('ok: OBS opt-in, origin, field whitelist and clearing');
  } finally {
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
