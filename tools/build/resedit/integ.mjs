import * as PE from 'pe-library'; import fs from 'fs';
const exe = PE.NtExecutable.from(fs.readFileSync(process.argv[2]), { ignoreCert: true });
const r = PE.NtExecutableResource.from(exe);
for (const e of r.entries) if (e.type === 'INTEGRITY') console.log(e.id, e.lang, Buffer.from(e.bin).toString('utf8'));
