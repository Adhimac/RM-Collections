# Local Windows MongoDB replica set

Order inventory reservations require transactions. The current local service was inspected as MongoDB Server 8.0.9, Windows service `MongoDB`, using:

- Config: `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`
- Existing data directory: `C:\Program Files\MongoDB\Server\8.0\data`
- Listener: `127.0.0.1:27017`
- Service account: `NT AUTHORITY\NetworkService`

The `rose_mariya_collections` database and expected collections were accessible during inspection. The collections were empty at that time. The setup below retains the existing `dbPath`; it does not drop or recreate the database.

## Configure the service (run PowerShell as Administrator)

1. Back up the service config before editing it:

   ```powershell
   $configPath = 'C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg'
   $backupPath = "$configPath.pre-rs0-$(Get-Date -Format 'yyyyMMdd-HHmmss').bak"
   Copy-Item -LiteralPath $configPath -Destination $backupPath
   Get-FileHash -LiteralPath $configPath, $backupPath -Algorithm SHA256
   ```

   Confirm the hashes match. Keep the backup until the replica set is verified.

2. Inspect the config and confirm its existing `storage.dbPath` is still the path above. If it already has a `replication:` section, edit that section rather than adding a duplicate. Otherwise add:

   ```yaml
   replication:
     replSetName: rs0
   ```

   Leave the existing log, network, security, and storage settings intact.

3. Restart the existing Windows service:

   ```powershell
   Restart-Service -Name MongoDB
   Get-Service -Name MongoDB
   ```

   If the service does not start, restore the backup config and restart the service before proceeding:

   ```powershell
   Copy-Item -LiteralPath $backupPath -Destination $configPath -Force
   Start-Service -Name MongoDB
   ```

## Initialize and verify `rs0`

Using `mongosh` (install/use the MongoDB Shell if it is not present):

```powershell
mongosh "mongodb://127.0.0.1:27017/admin"
```

In the shell, initialize only if it has not already been initialized:

```javascript
rs.initiate({
  _id: "rs0",
  members: [{ _id: 0, host: "127.0.0.1:27017" }]
})
```

Wait for election, then verify:

```javascript
rs.status().set
rs.status().myState
db.hello().setName
db.hello().isWritablePrimary
```

Expected values are set name `rs0`, state `1`, and `isWritablePrimary: true`. If `rs.initiate()` reports that a replica set is already initialized, inspect `rs.status()` instead of initializing again.

Confirm the original application database and collections are still present:

```javascript
use rose_mariya_collections
show collections
```

Do not run `dropDatabase`, remove the existing data directory, or initialize a new `dbPath` as part of this setup.

## Point the backend to the replica set

After the primary is elected, change only the `MONGO_URI` assignment in the untracked `backend/.env` to:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/rose_mariya_collections?replicaSet=rs0
```

The same development URI is in `.env.example`. Restart the backend and confirm its normal MongoDB connection message. The actual `.env` must remain private and must not be committed.

## Start and stop MongoDB later

Run these commands from an elevated PowerShell window:

```powershell
Start-Service -Name MongoDB
Get-Service -Name MongoDB
```

To stop it for maintenance, use `Stop-Service -Name MongoDB`. The database files remain in the configured data directory.
