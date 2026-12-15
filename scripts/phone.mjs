import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { createServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'

const addresses = Object.values(networkInterfaces()).flat()
  .filter(ip => ip.family === 'IPv4' && !ip.internal).map(ip => ip.address)
const pem = execFileSync('openssl', ['req', '-new', '-x509', '-newkey', 'rsa:2048',
  '-nodes', '-keyout', '-', '-days', '7', '-sha256', '-subj', '/CN=localhost',
  '-addext', 'basicConstraints=critical,CA:FALSE',
  '-addext', 'keyUsage=critical,digitalSignature,keyEncipherment',
  '-addext', 'extendedKeyUsage=serverAuth',
  '-addext', ['subjectAltName=DNS:localhost,IP:127.0.0.1', ...addresses.map(ip => 'IP:' + ip)].join(',')
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const key = pem.slice(0, pem.indexOf('-----BEGIN CERTIFICATE'))
const cert = pem.slice(key.length)

// Serve only the compiled page and its bundled assets over HTTP/1.1.
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
const port = 8443
createServer({ key, cert, ALPNProtocols: ['http/1.1'] }, (req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? '/index.html' : path
  const type = types[extname(file)]
  if (type && (file === '/index.html' || /^\/assets\/[\w.-]+$/.test(file))) {
    try {
      const data = readFileSync('dist' + file)
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
      return res.end(data)
    } catch { /* Unknown build asset. */ }
  }
  res.writeHead(404).end()
}).listen(port, '0.0.0.0', () => {
  for (const ip of ['localhost', ...addresses]) console.log('https://' + ip + ':' + port + '/')
})
