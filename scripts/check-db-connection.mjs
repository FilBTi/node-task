// Полная проверка входа в PostgreSQL по строке подключения из argv[2]:
// SSLRequest -> TLS -> StartupMessage -> SCRAM-SHA-256 -> select version().
import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

function parse(raw) {
  let value = raw.trim();
  if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
    value = value.slice(1, -1);
  }
  if (!/^postgres(ql)?:\/\//i.test(value)) throw new Error(`не строка подключения: ${value.slice(0, 30)}…`);
  const rest = value.replace(/^postgres(ql)?:\/\//i, '');
  const at = rest.lastIndexOf('@'); // пароль может содержать «@»
  const userInfo = rest.slice(0, at);
  const hostPart = rest.slice(at + 1);
  const colon = userInfo.indexOf(':');
  // Пароль в строке пользователя может содержать «%» без корректного кодирования.
  const safeDecode = (text) => {
    try { return decodeURIComponent(text); } catch { return text; }
  };
  const user = safeDecode(userInfo.slice(0, colon));
  const password = safeDecode(userInfo.slice(colon + 1));
  const [, host, port = '5432', path = '/postgres'] = hostPart.match(/^([^/:?]+)(?::(\d+))?(\/[^?]*)?/) ?? [];
  return { user, password, host, port: Number(port), database: path.slice(1) };
}

function connect(target) {
  return new Promise((resolve) => {
    const out = { host: `${target.host}:${target.port}`, user: target.user, database: target.database };
    const raw = net.connect({ host: target.host, port: target.port });
    let finished = false;
    const done = () => { if (finished) return; finished = true; try { raw.destroy(); } catch {} resolve(out); };
    raw.setTimeout(15_000);
    raw.once('timeout', () => { out.result = 'TIMEOUT'; done(); });
    raw.once('error', (e) => { out.result = `CONNECT ERROR ${e.code}: ${e.message}`; done(); });
    raw.once('connect', () => { const b = Buffer.alloc(8); b.writeInt32BE(8, 0); b.writeInt32BE(80877103, 4); raw.write(b); });
    raw.once('data', (first) => {
      if (first.toString('latin1') !== 'S') { out.result = 'SSL NOT ACCEPTED'; done(); return; }
      const secure = tls.connect({ socket: raw, servername: target.host, rejectUnauthorized: false });
      let buffer = Buffer.alloc(0);
      let scram = null;
      const send = (type, payload) => {
        const head = Buffer.alloc(5);
        head.write(type, 0, 'latin1');
        head.writeInt32BE(payload.length + 4, 1);
        secure.write(Buffer.concat([head, payload]));
      };
      secure.once('secureConnect', () => {
        out.tls = secure.getProtocol();
        const startup = Buffer.concat([
          Buffer.from(`user\0${target.user}\0`),
          Buffer.from(`database\0${target.database}\0`),
          Buffer.from('client_encoding\0UTF8\0'),
          Buffer.alloc(1),
        ]);
        const head = Buffer.alloc(8);
        head.writeInt32BE(8 + startup.length, 0);
        head.writeInt32BE(196608, 4);
        secure.write(Buffer.concat([head, startup]));
      });
      secure.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length >= 5) {
          const type = String.fromCharCode(buffer[0]);
          const length = buffer.readInt32BE(1);
          if (buffer.length < 1 + length) break;
          const body = buffer.subarray(5, 1 + length);
          buffer = buffer.subarray(1 + length);
          if (type === 'R') {
            const code = body.readInt32BE(0);
            if (code === 0) out.auth = 'trust';
            if (code === 10) {
              const nonce = crypto.randomBytes(18).toString('base64');
              scram = { clientFirstBare: `n=,r=${nonce}` };
              const clientFirst = Buffer.from(`n,,${scram.clientFirstBare}`);
              const size = Buffer.alloc(4);
              size.writeInt32BE(clientFirst.length, 0);
              send('p', Buffer.concat([Buffer.from('SCRAM-SHA-256\0'), size, clientFirst]));
            }
            if (code === 11) {
              const serverFirst = body.toString('latin1', 4);
              const f = Object.fromEntries(serverFirst.split(',').map((kv) => kv.split('=')));
              const salted = crypto.pbkdf2Sync(target.password, Buffer.from(f.s, 'base64'), Number(f.i), 32, 'sha256');
              const clientKey = crypto.createHmac('sha256', salted).update('Client Key').digest();
              const storedKey = crypto.createHash('sha256').update(clientKey).digest();
              const withoutProof = `c=biws,r=${f.r}`;
              const authMessage = `${scram.clientFirstBare},${serverFirst},${withoutProof}`;
              const sig = crypto.createHmac('sha256', storedKey).update(authMessage).digest();
              const proof = Buffer.from(clientKey.map((byte, i) => byte ^ sig[i]));
              send('p', Buffer.from(`${withoutProof},p=${proof.toString('base64')}`));
            }
            if (code === 12) { out.auth = 'SCRAM-SHA-256 OK'; send('Q', Buffer.from('select version()\0')); }
          }
          if (type === 'E') { out.result = body.toString('latin1').replace(/\0/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 170); done(); return; }
          if (type === 'D') {
            out.version = body.toString('utf8', 2).replace(/\0/g, '').trim();
            out.result = 'CONNECTED';
            send('X', Buffer.alloc(0));
            done();
            return;
          }
        }
      });
      secure.on('error', (e) => { out.result = `TLS ERROR ${e.code ?? e.message}`; done(); });
    });
  });
}

const target = parse(process.argv[2] ?? '');
console.log(`\n>>> ${process.argv[3] ?? ''}`);
console.log(JSON.stringify(await connect(target), null, 2));
