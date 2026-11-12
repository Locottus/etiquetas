import http from 'node:http';
const request = http.get({ host: '127.0.0.1', port: 3000, path: '/smtp/health', headers: { authorization: `Bearer ${process.env.SMTP_API_TOKEN}` }, timeout: 3000 }, response => {
  response.resume();
  process.exitCode = response.statusCode === 200 ? 0 : 1;
});
request.on('error', () => { process.exitCode = 1; });
request.on('timeout', () => request.destroy());
