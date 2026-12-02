// cPanel/Passenger startup file for the Next.js dashboard.
const http = require('node:http');
const next = require('next');

const app = next({ dev: false, dir: __dirname });
const port = Number(process.env.PORT) || 3000;
app
  .prepare()
  .then(() => {
    const handle = app.getRequestHandler();
    http.createServer((request, response) => handle(request, response)).listen(port, '127.0.0.1');
  })
  .catch(() => {
    console.error('Dashboard failed to start.');
    process.exitCode = 1;
  });
