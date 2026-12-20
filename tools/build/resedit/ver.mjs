// Sets Padshift.exe's file and product version. Usage: node ver.mjs <Padshift.exe> <x.y.z>
import * as ResEdit from 'resedit';
import * as PE from 'pe-library';
import fs from 'fs';
const [f, v] = process.argv.slice(2);
const [a, b, c] = String(v).split('.').map(Number);
if (![a, b, c].every(Number.isInteger)) { console.error('usage: node ver.mjs <Padshift.exe> <x.y.z>'); process.exit(1); }
const exe = PE.NtExecutable.from(fs.readFileSync(f), { ignoreCert: true });
const res = PE.NtExecutableResource.from(exe);
for (const vi of ResEdit.Resource.VersionInfo.fromEntries(res.entries)) {
  vi.setFileVersion(a, b, c, 0);
  vi.setProductVersion(a, b, c, 0);
  for (const l of vi.getAllLanguagesForStringValues()) vi.setStringValues(l, { FileVersion: `${a}.${b}.${c}.0`, ProductVersion: `${a}.${b}.${c}.0` });
  vi.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(f, Buffer.from(exe.generate()));
const chk = ResEdit.Resource.VersionInfo.fromEntries(PE.NtExecutableResource.from(PE.NtExecutable.from(fs.readFileSync(f), { ignoreCert: true })).entries)[0];
console.log('exe version now', JSON.stringify(chk.getStringValues(chk.getAllLanguagesForStringValues()[0]).FileVersion));
