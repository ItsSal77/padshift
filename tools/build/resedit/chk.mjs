import * as PE from 'pe-library'; import fs from 'fs';
for (const f of process.argv.slice(2)) {
  const exe = PE.NtExecutable.from(fs.readFileSync(f), { ignoreCert: true });
  const r = PE.NtExecutableResource.from(exe);
  const c = {}; for (const e of r.entries) c[e.type] = (c[e.type] || 0) + 1;
  const sec = exe.getAllSections().map((s) => s.info.name.replace(/\0/g, '')).join(',');
  const cert = exe.getSectionByEntry(PE.Format.ImageDirectoryEntry.Certificate);
  console.log(f.split('/').slice(-2).join('/'), JSON.stringify(c), sec, 'cert', !!cert);
}
