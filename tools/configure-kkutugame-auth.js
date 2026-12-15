'use strict';

// Run from the KKuTu project root. Preserves all existing provider credentials.
const fs = require('fs');
const path = require('path');

const authPath = path.resolve(process.cwd(), 'Server', 'lib', 'sub', 'auth.json');
const legacyPath = path.resolve(process.cwd(), 'Server', 'lib', 'sub', 'kkutugame-oauth.json');
const examplePath = path.resolve(process.cwd(), 'Server', 'lib', 'sub', 'kkutugame-oauth.example.json');

if (!fs.existsSync(authPath)) {
    console.error('auth.json was not found. Run this script from the KKuTu project root.');
    process.exit(1);
}

let auth;
try {
    auth = JSON.parse(fs.readFileSync(authPath, 'utf8'));
} catch (error) {
    console.error('auth.json is not valid JSON: ' + error.message);
    process.exit(1);
}

if (!auth || typeof auth !== 'object' || Array.isArray(auth)) {
    console.error('auth.json must contain a JSON object.');
    process.exit(1);
}

let legacy = {};
if (fs.existsSync(legacyPath)) {
    try {
        legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf8')) || {};
    } catch (error) {
        console.error('Legacy KKuTuGame config could not be read; auth.json was not changed.');
        process.exit(1);
    }
}

const current = auth.kkutugame && typeof auth.kkutugame === 'object' ? auth.kkutugame : {};
const merged = {};
['clientID', 'clientSecret', 'callbackURL'].forEach(function(key) {
    const currentValue = typeof current[key] === 'string' ? current[key].trim() : '';
    const legacyValue = typeof legacy[key] === 'string' ? legacy[key].trim() : '';
    merged[key] = currentValue || legacyValue || '';
});
auth.kkutugame = merged;

const backupPath = authPath + '.bak-' + new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
try {
    fs.copyFileSync(authPath, backupPath, fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(authPath, JSON.stringify(auth, null, 2) + '\n', 'utf8');
} catch (error) {
    console.error('Could not update auth.json: ' + error.message);
    process.exit(1);
}

// The example file is obsolete. A real legacy config is left untouched as a safety backup.
if (fs.existsSync(examplePath)) fs.unlinkSync(examplePath);

console.log('auth.json updated. Existing provider credentials were preserved.');
console.log('Backup: ' + backupPath);
console.log('KKuTuGame fields: clientID, clientSecret, callbackURL');
if (fs.existsSync(legacyPath)) {
    console.log('Legacy kkutugame-oauth.json was left in place as a backup; the updated login code no longer reads it.');
}
console.log('Set callbackURL to https://your-server.example/login/kkutugame/callback if that is your registered redirect URI.');
