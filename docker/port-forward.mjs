// The demo binds its inspector outputs (53371 and 53372) to localhost, and a
// port Docker publishes arrives on the container's own interface, not on
// localhost. This listens on that interface, on the same ports, and passes
// each connection on to localhost, so the viewer link the demo prints
// (http://localhost:53371/...) works from the host unchanged. lib/ and demo/
// are left as they are. The demo's REST API (8889) listens on every
// interface already.
import net from 'node:net';
import os from 'node:os';

const ports = [53371, 53372];
const addresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((entry) => entry && entry.family === 'IPv4' && !entry.internal)
  .map((entry) => entry.address);

for (const address of addresses) {
  for (const port of ports) {
    net
      .createServer((client) => {
        const upstream = net.connect(port, 'localhost');
        const close = () => {
          client.destroy();
          upstream.destroy();
        };
        client.on('error', close);
        upstream.on('error', close);
        client.pipe(upstream).pipe(client);
      })
      .listen(port, address, () => console.log(`[port-forward] ${address}:${port} -> localhost:${port}`));
  }
}
