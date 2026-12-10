import { mkdir, copyFile, rm } from 'node:fs/promises';
import { build } from 'esbuild';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
await mkdir('.built-functions',{recursive:true});
for(const f of ['app.js','index.html','members.css','pdf.js','invoice-studio-logo.png','style.css'])await copyFile(f,'dist/'+f);
await copyFile('member-workspace-function.mjs','.built-functions/workspace.mjs');
await build({entryPoints:['members.entry.js'], bundle:true, platform:'browser', format:'esm', target:'es2022', outfile:'dist/members.js'});
