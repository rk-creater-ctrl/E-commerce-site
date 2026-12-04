import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function run(cmd, cwd) {
  console.log(`\n> [${path.basename(cwd)}] ${cmd}`);
  const env = { ...process.env };
  delete env.NODE_ENV;
  execSync(cmd, { cwd, stdio: 'inherit', env });
}

const customerDir = path.join(rootDir, 'customer-frontend');
const adminDir = path.join(rootDir, 'admin-dashboard');
const backendPublicDir = path.join(rootDir, 'backend', 'public');
const outDir = path.join(rootDir, 'dist');

if (!fs.existsSync(path.join(customerDir, 'node_modules'))) {
  run('npm install --include=dev', customerDir);
}
run('npm run build', customerDir);

if (!fs.existsSync(path.join(adminDir, 'node_modules'))) {
  run('npm install --include=dev', adminDir);
}
run('npm run build', adminDir);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.cpSync(path.join(customerDir, 'dist'), outDir, { recursive: true });
fs.cpSync(path.join(adminDir, 'dist'), path.join(outDir, 'admin-app'), { recursive: true });
if (fs.existsSync(backendPublicDir)) {
  fs.cpSync(backendPublicDir, path.join(outDir, 'uploads'), { recursive: true });
}

console.log('\n✅ Assembled Vercel output directory at ./dist (storefront + /admin-app + /uploads)');
