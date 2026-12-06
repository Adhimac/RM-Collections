import '../config/env.js';
import connectDatabase from '../config/db.js';
import { provisionInitialAdmin } from '../services/adminService.js';
import mongoose from 'mongoose';

async function main() {
  const email = process.env.INITIAL_ADMIN_EMAIL;
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  const name = process.env.INITIAL_ADMIN_NAME || '';
  if (!email || !password) {
    throw new Error('Set INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD before provisioning.');
  }

  await connectDatabase();
  const result = await provisionInitialAdmin({ email, password, name });
  console.log(
    result.created
      ? 'Initial admin provisioned. Remove the initial admin credentials from the environment.'
      : 'An admin with that email already exists; no changes were made.'
  );
}

main()
  .catch((error) => {
    console.error(
      `Admin provisioning failed (${error.name ?? 'Error'}). Check configuration and database availability.`
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
