'use strict';

// One short-lived snapshot. Never expose arbitrary game state to browser sources.
module.exports = function createObsRoute(origin, send) {
  let current = null;
  let expires = 0;
  return (req, res) => {
    if (req.headers.host !== new URL(origin).host) return send(res, 403, 'Forbidden');
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      return send(res, 200, JSON.stringify(Date.now() < expires ? current : null), 'application/json');
    }
    if (req.method !== 'PUT') return send(res, 405, 'Method not allowed');
    if (req.headers.origin !== origin || req.headers['x-scudap'] !== '1') return send(res, 403, 'Forbidden');
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { if (body.length <= 2048) body += chunk; });
    req.on('end', () => {
      if (body.length > 2048) return send(res, 413, 'Snapshot too large');
      try {
        const data = JSON.parse(body);
        const fields = ['course', 'car', 'race', 'checks', 'goal'];
        if (data !== null && !fields.every(k => typeof data[k] === 'string' && data[k].length <= 160)) {
          return send(res, 400, 'Invalid overlay');
        }
        current = data && Object.fromEntries(fields.map(k => [k, data[k]]));
        expires = Date.now() + 4000;
        send(res, 204, '');
      } catch { send(res, 400, 'Invalid overlay'); }
    });
  };
};
