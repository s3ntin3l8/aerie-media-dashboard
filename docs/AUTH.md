# Authentication

AERIE **always requires authentication**. There are two modes:

- **OIDC** — any OpenID Connect provider (Authentik, Keycloak, Google, Pocket-ID, Zitadel, …).
  Enabled when `OIDC_ISSUER` + `OIDC_CLIENT_ID` + `OIDC_CLIENT_SECRET` are all set.
- **Local admin** — when OIDC is not configured, the first visit to `/login` shows a
  **create-admin** setup form. After that, `/login` is an email + password sign-in. Passwords
  are hashed (scrypt) at rest. See [Local admin](#local-admin-no-oidc) below.

> This page covers **signing in to AERIE**. Separately, AERIE can read Authentik's API to surface
> *which groups can access each app* as a read-only admin insight — that's a different feature; see
> [`docs/services/authentik.md`](services/authentik.md).

---

## OIDC setup (generic)

### 1. Create an OAuth2 / OpenID client in your provider

- **Client type**: Confidential
- **Grant**: Authorization Code (PKCE)
- **Redirect URI**:
  ```
  https://<AERIE_PORTAL_URL>/api/auth/callback/<OIDC_PROVIDER_ID>
  ```
  With the default `OIDC_PROVIDER_ID=oidc` that is
  `https://media.example.com/api/auth/callback/oidc`.
- Copy the **Issuer URL**, **Client ID** and **Client Secret**.

### 2. Emit a groups claim (for the admin role)

Role is derived from group membership. Configure your IdP to emit a `groups` claim (the claim
name is configurable via `OIDC_GROUPS_CLAIM`). Members of `AERIE_ADMIN_GROUP` get the `admin`
role; everyone else is `user`.

`AERIE_ADMIN_GROUP` can be **any existing group name in your IdP** — you don't have to create a
dedicated `admins` group. To gate admin on, say, your existing `Plex admins` group, just set
`AERIE_ADMIN_GROUP=Plex admins`.

> **Matching caveats.** The group name is matched **exactly and case-sensitively** — `plex admins`
> will *not* match a group named `Plex admins`. Group names containing spaces only work when the
> claim is emitted as a **list/array** (the Authentik mapping below returns `list(...)`, so it is);
> a scope mapping that returns a single delimited *string* gets split on whitespace/commas, which
> would break a multi-word name like `Plex admins`.

If your IdP can't emit groups (e.g. Google), use `AERIE_ADMIN_EMAILS` instead — a comma-separated
allow-list of emails that get admin (matched case-insensitively).

> **Authentik example.** The `groups` claim isn't emitted by default. Create a **Scope Mapping**
> (Customisation → Property Mappings) named `groups`, scope name `groups`, expression:
> ```python
> return list(request.user.ak_groups.values_list("name", flat=True))
> ```
> then add it under the provider's **Advanced settings → Scopes**.

### 3. Set AERIE env vars

```bash
OIDC_ISSUER=https://idp.example.com/application/o/aerie/
OIDC_CLIENT_ID=<client id>
OIDC_CLIENT_SECRET=<client secret>
OIDC_PROVIDER_NAME=Authentik          # login button: "Continue with Authentik"
OIDC_PROVIDER_ID=oidc                 # callback path segment
AUTH_SECRET=$(openssl rand -base64 32)
AERIE_ADMIN_GROUP=admins              # any IdP group name, e.g. "Plex admins" (exact, case-sensitive)
# AERIE_ADMIN_EMAILS=you@example.com  # alternative to groups
# AUTH_SESSION_MAX_AGE=86400          # Aerie session lifetime (s); default 24h
```

> **Session lifetime.** `AUTH_SESSION_MAX_AGE` (seconds, default 24h) bounds Aerie's own JWT
> session. Keep it near your IdP's session duration so Aerie doesn't stay signed in long after the
> **forward-auth** session behind embedded services has expired — otherwise reopening a service
> embed redirects the iframe to a login page that refuses framing (see `docs/EMBEDDING.md`). The
> JWT is *sliding* (refreshed on activity), so this bounds **idle** lifetime, not active use.

> **The redirect URI must match exactly.** The callback path is
> `…/api/auth/callback/<OIDC_PROVIDER_ID>` — with the default `OIDC_PROVIDER_ID=oidc` it ends in
> `oidc` (spelling: `o-i-d-c`, *not* `oicd`). Providers like Authentik match the redirect URI
> **strictly**, so a typo or a stale path registered in the IdP surfaces as
> *"The request fails due to a missing, invalid, or mismatching redirection URI (redirect_uri)."*
> Register the exact path the app sends, or override the segment with `OIDC_PROVIDER_ID`.

---

## Sections and permission levels

Besides the `admin` / `user` role, each group has one level per section: `none`, `read` or
`write`. The server checks it in every action it guards; hiding a button is never the protection.

| Section | Read | Write | `friends` | `guests` |
|---|---|---|---|---|
| `requests` | See own requests | Ask for titles, change or cancel own requests until they are approved, report a problem | write | none |
| `approvals` | See everyone's requests and reports | Approve, decline, answer reports | none | none |
| `library` | See what's here and in which quality | Monitor, search, replace, add, delete | read | none |
| `downloads` | See the queue | Pause, remove, block, import | none | none |
| `streams` | See who's watching what | (same as read) | none | none |
| `system` | See the simple status | See every service and the server, restart services, write announcements | read | none |

The table describes what each level is for. The Requests page (`/requests`) opens with `requests` or
`approvals` read: `approvals` shows the requests waiting for a decision ("To decide") and, under "Everyone",
everyone's decided requests (who asked, where it stands, who decided), narrowed by status, person and title;
`requests` shows one's own, with the settled ones at the end under "Earlier". A switch leads between what a
person may see. One's own request that is ready or partly ready says in which quality, also without
`library` read. The System page (`/system`) needs `system` write, also for
dismissing a problem there, which only changes what that person sees, and the
Streams page (`/streams`, "Who's watching") `streams` read, with its history. The technical details of a stream
(codecs, data rate, player, IP address and place, also in the history) need `system` write; `system` read gives the status in the top bar and `/status/simple`. Without `streams` read, `/api/history` gives a signed-in person only their own entries, matched by account id, never by name, and the media server's account id is sent to admins only. Not every operation listed exists yet, and editing
another person's request, or cancelling one that still waits, stays admin-only at any level.

A title removed through Aerie with its files takes its requests out of the request system (removing it
and keeping the files leaves them there). Aerie keeps them (title, seasons,
dates, and the requester's name and id there, never an address) and lists them under "Earlier" and "Everyone" (there only under "All") as "Removed since".
"Remove request" under "Everyone" needs `approvals` read and `library` write: it removes anyone's approved
request, also without `requests` write, as long as none of it is here yet. It doesn't stop a download or delete
anything from the library.

`downloads` write includes importing a stuck download by hand. To correct what a file is, its dialog
searches the movie and series titles in Radarr and Sonarr and lists a season's episodes, also for someone
without `library` read.

The "Free up space" page (`/library/space`) needs `library` write and shows how full each disk is, also
without `system` read. A path that names a service the person may not see is left out. Its tab "By person", and the
sentence on a waiting request about how much space the asker's titles use, also need `approvals` read, as does
the line saying who asked for a title under "Not watched for long".

"Library in numbers" (`/library/numbers`) needs `library` read and shows no sizes there. Each part of its "Space"
section has levels of its own: one's own requests also `requests` read, the size of the whole library `library`
write, and space by person `library` write and `approvals` read.

Film series (the library's "Collections" and `/library/collection/{id}`) need `library` read. Whether a missing movie
was asked for shows only with `requests` read, and the Request button needs `requests` write.

"What happened" on a title's page (grabs, imports, removals) is for admins only, whatever the level of `library`.

"Leaving soon": marking a title and taking it off need `library` write; `library` read sees the marked titles and dates on Discover and the title page (on the Requests page, one's own, also with `requests` read); "Please keep" needs `requests` write and `library` read.

The Notifications page (`/notifications`, in the account menu) is open to everyone signed in. Which kinds
a person can choose follows their levels, and the levels are checked again when a notification is sent:
my requests and reports need `requests` write, series I follow `library` read, new requests and reports `approvals` write, services and
disks `system` write, announcements nothing.

With `library` read a person can follow a series ("Follow" on its page, listed under "Series you follow" in
the account menu) and hear when new episodes are ready, without asking for anything. A follow ends when the
person loses `library` read or the series leaves the library. The messages need Sonarr, Overseerr and a
media server (Tautulli or Jellyfin).

"Choose another release" on a problem report needs `approvals` write and `library` write: it grabs the new
release and blocks the one the file came from.

Choosing a quality profile when asking for a title needs `library` write as well; without it the
request service's default profile applies.

Change the levels in **Admin → Permissions** (`/admin/permissions`). A change applies on the
person's next request or poll; they don't have to sign in again.

- **Admins** always have `write` everywhere. The admin group can't be edited.
- **Groups** can be added and removed on that page. A new group starts with `none` everywhere.
  Removing one deletes its levels and visibility rules, and unsets the fallback if it named that
  group. The admin group, `friends` and `guests` are built in and can't be removed. The admin group is
  the one named in `AERIE_ADMIN_GROUP` (`admins` if unset). If you use another name and an installation
  still lists `admins`, that is an ordinary group: nobody removes it for you, because people may be in
  it, and once you remove it, it stays away. A group declared under
  `groups:` in the config file comes back (without levels) on the next start unless you remove it
  from the file too. Names are trimmed and otherwise kept as typed; a name with spaces or commas
  only matches when the claim is a list (see the matching caveats above).
- **Which groups count.** The names in the groups claim are compared (exactly, case-sensitively)
  with the groups AERIE knows: the admin group, `friends`, `guests`, any declared under `groups:` in
  the config file and any added on the Permissions page. Someone in several gets the highest level of each section. A group added after
  the first start has no levels, so `none` everywhere, until you set them.
- **Fallback group.** Someone in none of those groups gets the levels of the group named in the
  deployment setting `fallbackGroup` (**People in none of these groups** on the Permissions page),
  or `none` everywhere if it isn't set.
- **New installations** leave the fallback unset: put your members into a `friends` group in your
  IdP (and emit the groups claim, see above).
- **Upgrades.** If AERIE already had a non-admin user when the levels were first created,
  `fallbackGroup` is set to `friends`, and `guests` and the groups declared in the config file
  get the levels of `friends`, so nobody loses the ability to request. Later starts never overwrite stored levels.
- **Levels need OIDC.** Without it there are only local accounts, and those are admins.

---

## Service visibility

**Admin → Permissions** (or `visibility:` in the config file) says which group may see which
service. The server applies it: what a non-admin receives contains only the services they may see.

- **Admins** see every service.
- Someone sees a service if **any** of their groups may. A group without a rule for it follows the
  category default: streaming and request services are visible, everything else is not.
- A `visibility:` rule in the config file that names a group AERIE doesn't know (for example a removed
  `admins`) is ignored, with a warning in the log.
- The groups that count are the same as for levels (above): the listed ones, else the fallback
  group, else none — and then they see no service. The same applies if the rules can't be read.
- `/s/<id>` answers "not found" for a hidden service, exactly as for one that doesn't exist, and
  `system` write only restarts services the person can see.
- Titles that come from a hidden service (recently added, upcoming, queue, covers) still appear,
  but nothing names the service: its id and host are left out or replaced by a neutral alias,
  books, subtitle and download-client figures of a hidden service are left out; stream and host
  figures stay. Non-admins get no path into Radarr/Sonarr.
- A change applies on the next poll. Access rights inside a service or in the identity provider
  are not affected.

---

## Local admin (no OIDC)

Leave the `OIDC_*` vars unset. On first run, any route redirects to `/login`, which shows a
**Create admin account** form (name, email, password). Submitting it creates an `admin` user with
a hashed password and signs you in. Subsequent visits show an email + password login.

- Still set `AUTH_SECRET` in production (stable JWT signing) and `ENCRYPTION_KEY` (service-secret
  encryption).
- The create-admin form is only available while OIDC is off **and** no admin exists yet.
