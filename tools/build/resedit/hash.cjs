const asar = require('@electron/asar'); const crypto = require('crypto');
for (const f of process.argv.slice(2)) console.log(f.split('/').slice(-3).join('/'), crypto.createHash('sha256').update(asar.getRawHeader(f).headerString).digest('hex'));
