const { Client } = require('ssh2');

const conn = new Client();
const cmd = process.argv.slice(2).join(' ');

if (!cmd) {
  console.error("Usage: node ssh_run.js <command>");
  process.exit(1);
}

conn.on('ready', () => {
  conn.exec(cmd, (err, stream) => {
    if (err) {
      console.error('Execution error:', err);
      conn.end();
      process.exit(1);
    }
    stream.on('close', (code, signal) => {
      conn.end();
    }).on('data', (data) => {
      process.stdout.write(data);
    }).stderr.on('data', (data) => {
      process.stderr.write(data);
    });
  });
}).on('error', (err) => {
  console.error('Connection error:', err);
}).connect({
  host: '82.112.228.6',
  port: 65002,
  username: 'u657679211',
  password: 'bh@VIN9726998291'
});
