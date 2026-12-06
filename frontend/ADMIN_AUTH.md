# Admin frontend authentication

The current backend returns a bearer token from `POST /api/admin/login` and does not issue an HttpOnly cookie. The frontend therefore keeps the token in React memory only. It is not written to localStorage, sessionStorage, cookies, or URL state. A full page refresh clears the session and requires another login. A successful login also expires from frontend state when the backend's `expiresIn` interval elapses; a backend 401 clears the session and redirects protected pages to sign in.

This reduces persistence and exposure to token theft from browser storage, but a bearer token available to the running JavaScript can still be read by injected script. For stronger protection, update the backend to issue and clear an HttpOnly, Secure, SameSite cookie and add appropriate CSRF protection, then switch the frontend to credentialed requests.

Set `VITE_API_BASE_URL` to the backend API root (for example `http://localhost:4000/api`) in the frontend environment. Do not put credentials in frontend environment variables.
