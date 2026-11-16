import { grantAdminRole, ADMIN_EMAIL } from './auth.js';
import { ready, closeDb } from './db.js';

const email = process.argv[2] || ADMIN_EMAIL;
await ready;
const result = await grantAdminRole(email);
if (!result.ok) {
  console.error(`Aucun compte trouvé pour ${result.email}. Créez d’abord le compte, puis relancez ce script.`);
  await closeDb();
  process.exit(1);
}
console.log(`Rôle administrateur attribué à ${result.email}.`);
await closeDb();
