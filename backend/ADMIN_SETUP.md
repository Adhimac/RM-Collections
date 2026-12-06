# Initial admin setup

Admin accounts cannot be registered through the API. Provision the first account from the backend command line only.

1. Generate a random JWT key (at least 32 bytes):

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

2. Put the generated value in the untracked `backend/.env` as `JWT_SECRET`. Set `MONGO_URI` and the initial admin values there as well:

   ```dotenv
   INITIAL_ADMIN_EMAIL=admin@example.com
   INITIAL_ADMIN_PASSWORD=<unique password, at least 12 characters with upper/lowercase, a number and a symbol>
   INITIAL_ADMIN_NAME=Store Admin
   ```

   Do not commit `.env` or share its values. The password is limited to 72 UTF-8 bytes because bcrypt only processes up to 72 bytes.

3. From `backend/`, run:

   ```powershell
   npm run admin:provision
   ```

The script creates the admin only when that normalized email is not already present. Re-running it does not reset or overwrite an account. Remove `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` from the environment after provisioning. Rotate `JWT_SECRET` deliberately because existing tokens become invalid when it changes.

Login through `POST /api/admin/login` with JSON `{ "email": "...", "password": "..." }`. Send the returned token on management requests as `Authorization: Bearer <token>`.

Admin device image uploads use the same bearer token. Configure the server-side Cloudinary values and review the endpoints in [CLOUDINARY_SETUP.md](./CLOUDINARY_SETUP.md).
