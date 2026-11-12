const net = require('node:net');
const readline = require('node:readline');

async function main() {
  const socket = net.createConnection(25, process.env.PROBE_HOST || 'smtp-server');
  socket.setTimeout(5000, () => socket.destroy(new Error('SMTP probe timed out')));
  const lines = readline.createInterface({ input: socket })[Symbol.asyncIterator]();
  async function reply() {
    for (;;) {
      const { value, done } = await lines.next();
      if (done) throw new Error('SMTP connection closed before a reply');
      if (/^\d{3} /.test(value)) return Number(value.slice(0, 3));
    }
  }
  try {
    let code = await reply();
    for (const command of [
      'EHLO probe.example.invalid',
      `MAIL FROM:<${process.env.PROBE_FROM || 'notificaciones@fast-price.com'}>`,
      'RCPT TO:<recipient@example.invalid>'
    ]) {
      if (code >= 500) break;
      socket.write(`${command}\r\n`);
      code = await reply();
    }
    if (code < 500) throw new Error(`SMTP policy unexpectedly allowed the message: ${code}`);
    console.log(`SMTP policy rejected probe (${code})`);
  } finally { socket.destroy(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
