# MonsterASP / shared hosting SQL

## Do this (new or broken DB)

MonsterASP’s web SQL Manager:
- does **not** support `GO`
- **splits on `;`** (breaks `DECLARE` / `IF … BEGIN … END`)
- treats index key-length **warnings as errors**

Connect to the target database in MonsterASP’s SQL Manager before running a script. The SQL files in this folder contain no `GO`, `USE`, or semicolon delimiters.

## New or reset database

Run [`FreshInstall.sql`](FreshInstall.sql) once. It creates the current full schema, including changes through migration 028. It is safe to re-run against this app’s schema, but it is not a data backup or migration mechanism.

[`DropAllTables.sql`](DropAllTables.sql) is destructive and removes all tables in the current database. Use it only when intentionally resetting a database whose contents can be discarded, then run `FreshInstall.sql`.

Do not run the numbered migration history as a fresh-install chain. Those scripts are for local development and for carefully upgrading older databases in order. Review each migration’s header and data effects before applying it to an existing hosted database. In particular, do not run `001_CreateSchema.sql` or `002_SeedData.sql` on a database containing data you need.

After installing, configure the deployed app’s connection string and replace the `Auth:SeedAdmins` passwords with private values. The app creates admins on first start.

## Utility (optional)

| Script | When |
|--------|------|
| `../005_UnblockUserByPhone.sql` | Unblock a user — edit `@Phone` at the top first |

## Local development

```powershell
sqlcmd -S "(localdb)\MSSQLLocalDB" -E -Q "IF DB_ID(N'SellaSolarAdmin') IS NULL CREATE DATABASE SellaSolarAdmin;"
sqlcmd -S "(localdb)\MSSQLLocalDB" -E -d SellaSolarAdmin -i database\hosting\DropAllTables.sql
sqlcmd -S "(localdb)\MSSQLLocalDB" -E -d SellaSolarAdmin -i database\hosting\FreshInstall.sql
```
