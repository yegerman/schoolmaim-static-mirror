# Pointing schoolmaim.co.il at the Vercel copy

Snapshot taken **2026-08-17** from the authoritative nameservers. Re-check before acting —
`dig @ns1.sitesdepot.com schoolmaim.co.il ANY` and the commands at the bottom.

## Who controls what

| Role | Party | Contact |
|---|---|---|
| Registrar (ISOC-IL accredited) | **Interspace Ltd.**, Netanya | `domreg@interspace.net`, +972 73 2224440 |
| DNS operator (runs `ns1/ns2.sitesdepot.com`) | **Intervision — Internet Data Center Israel Ltd.**, 19 Yad Harutzim St, Netanya | `admin@intervision.co.il`, +972 9 8850480 |
| Web agency / server operator | **iconiq media** (reverse DNS of `185.60.171.25` is `iconiqmedia.co.il`) | via the site owner |
| Registrant of record | Gili Cohen | `gili@omamadesign.co.il`, +972 52 2406780 |

Interspace and Intervision are the same group — both list `domreg@interspace.net`, both in Netanya.
The domain is **Transfer Locked** and paid through **2027-04-02**.

## The current zone — all six records

| Name | Type | TTL | Value |
|---|---|---|---|
| `schoolmaim.co.il` | A | 86400 | `185.60.171.25` |
| `www` | CNAME | 86400 | `schoolmaim.co.il.` |
| `schoolmaim.co.il` | MX | 86400 | `50 mail.schoolmaim.co.il.` |
| `mail` | A | 86400 | `185.60.171.25` |
| `webmail` | A | 86400 | `185.60.171.25` |
| `ftp` | CNAME | 86400 | `schoolmaim.co.il.` |

No SPF, no DKIM, no DMARC, no AAAA, no CAA. SOA serial `2026040903`.

**Everything is on one IP — website and email both.** TTL is 24 hours everywhere.

## Read this before touching DNS: the email problem

`MX → mail.schoolmaim.co.il → 185.60.171.25` is the same server being decommissioned, and it is
answering on SMTP port 25 today. Mailboxes are in use.

Two separate deadlines, and the DNS change is the *easier* one:

1. **Website cutover** (this repo) — safe, reversible, does not touch mail if done as below.
2. **Email migration** — independent, and the hard deadline. When that server is switched off,
   the mailboxes go with it **regardless of DNS**. Mail needs moving to a real provider
   (Google Workspace, Microsoft 365, Zoho) with the mailbox contents copied over (IMAP transfer)
   *before* the server dies. Do not let the site cutover create the impression email is handled.

There is no SPF/DKIM/DMARC today, so whoever sets up the new mail host should add them.

## Target zone

Change only the two website records; leave the mail records exactly as they are.

| Name | Type | Value | Note |
|---|---|---|---|
| `schoolmaim.co.il` | A | `216.198.79.1` (and `64.29.17.1`) | **change** — Vercel apex |
| `www` | CNAME | `schoolmaim.co.il.` — leave as-is, it follows the apex | no change needed |
| `schoolmaim.co.il` | MX | `50 mail.schoolmaim.co.il.` | **keep untouched** |
| `mail` | A | `185.60.171.25` | **keep** until email is migrated |
| `webmail` | A | `185.60.171.25` | keep while the old server lives |
| `ftp` | CNAME | — | can be dropped; it only pointed at the old host |

These values came from Vercel's own API for this project
(`GET /v6/domains/{domain}/config`), which returns `216.198.79.1` / `64.29.17.1` as rank 1 and
the older `76.76.21.21` only as rank 2. Re-check before acting if time has passed — Vercel is
the authority on its own values.

## Two routes

**Route A — edit the records yourself (recommended, and confirmed available).**
Internic's panel has a working Zone editor at `portal.internic.co.il/zone/<id>`, logged in as the
registrant. The NS rows there are read-only, which is exactly right: nameservers never move, so
MX, `mail` and `webmail` stay untouched and email cannot break. Only the apex A record changes.
Falling back to asking Intervision/Interspace is only needed if that editor is unavailable.

**Route B — move the nameservers to Vercel.**
Only if you want DNS at Vercel long-term. Then the *entire* zone above must be recreated there
first — including MX and the `mail` A record — and only then the nameservers switched at
Interspace. Getting this wrong silently stops incoming mail. More moving parts, no benefit for
this project.

## Order of operations

1. Deploy and verify the Vercel preview (see `README.md`), add both domains in the Vercel project.
2. **Ask for the TTL to be lowered to 300 seconds on the apex A and `www`, and wait 24 hours.**
   At the current 86400 TTL, a mistake takes a full day to roll back; at 300 it takes minutes.
3. Make the two record changes (Route A).
4. Verify (below). Vercel issues the TLS certificate automatically once the records resolve.
5. Raise the TTL back to 3600+ after a few clean days.
6. Separately: migrate email, then finally retire the old server.

## Message to send (Hebrew)

To Intervision (`admin@intervision.co.il`) or Interspace (`domreg@interspace.net`) — Route A:

> שלום,
>
> אני פונה בנוגע לדומיין **schoolmaim.co.il**.
>
> האתר עובר לשרת חדש (Vercel) ואבקש לעדכן שתי רשומות DNS בלבד:
>
> 1. רשומת ה-A של הדומיין הראשי `schoolmaim.co.il` — לשנות ל-`216.198.79.1`
>    (אפשר להוסיף רשומת A שנייה: `64.29.17.1`)
> 2. רשומת `www` — להשאיר כפי שהיא (CNAME לדומיין הראשי), היא תעקוב אחרי השינוי
>
> **חשוב מאוד:** אנא **לא** לשנות את רשומת ה-MX ואת רשומות `mail` ו-`webmail`. הדואר
> האלקטרוני של הדומיין ממשיך לעבוד מול השרת הקיים בשלב זה, וכל שינוי בהן יפגע בקבלת הדואר.
>
> בנוסף, לפני השינוי אבקש להוריד את ה-TTL של שתי הרשומות הללו ל-300 שניות, ולהודיע לי
> כשזה בוצע — אעדכן מתי לבצע את השינוי עצמו.
>
> תודה רבה,
> [שם] — בעל הדומיין

If they ask for the change to go through the agency instead, the same two records are what
iconiq media need to change.

## Verification

Before (expect the old IP), and after (expect Vercel):

```bash
dig @ns1.sitesdepot.com +noall +answer schoolmaim.co.il A www.schoolmaim.co.il schoolmaim.co.il MX
```

After propagation:

```bash
dig +short schoolmaim.co.il A            # 216.198.79.1
dig +short www.schoolmaim.co.il          # schoolmaim.co.il. -> 216.198.79.1
dig +short schoolmaim.co.il MX           # 50 mail.schoolmaim.co.il.  (unchanged)
dig +short mail.schoolmaim.co.il         # 185.60.171.25              (unchanged)
curl -sI https://schoolmaim.co.il/ | head -1
curl -s -o /dev/null -w '%{http_code}\n' 'https://schoolmaim.co.il/%d7%9e%d7%97%d7%99%d7%a8%d7%99%d7%9d/'
```

The last one must return `200`, not `301` — that is `trailingSlash: true` in `vercel.json`
keeping every indexed URL intact.

**Then send a test email to a mailbox on the domain and confirm it arrives.** DNS looking right
is not proof that mail still flows.
