# DRAFT for Dev: switch on the daily "did not finish" email (2026-12-06)

Not sent. Rishon sends it after he says `ship` for this pull request. Run on the VPS, as root,
after the release with this pull request is live on pmrfp.com.

## What it is

One email each morning, Sunday to Friday, to the sign-up alert inbox (`SIGNUP_ALERT_EMAIL`, the same
inbox as the lead email). It lists the people who stopped part-way in the 24 hours before the run
(48 hours on Sunday, because there is no Saturday run):

- sign-ups that never confirmed their email (`_auth_pending_signup`, confirmed = 0);
- accounts that never finished set-up (`users_profile`, onboarding_completed = 0);
- Stripe checkout pages opened and not paid.

It reads only: the D1 app and auth databases and Stripe's checkout list. No table, no SQL to run.
It sends nothing on a day with nobody to list, and never anything to the people listed.

## 1. Dry run (sends nothing, returns counts only)

```sh
C=<the pmrfp.com app container, the one serving port 4323>
docker exec "$C" node -e 'fetch("http://127.0.0.1:4323/api/cron/signup-digest?dry=1",{headers:{authorization:"Bearer "+process.env.CRON_SECRET,host:"pmrfp.com","x-forwarded-host":"pmrfp.com","x-forwarded-proto":"https","x-forwarded-port":"443"}}).then(r=>r.json().then(b=>console.log(r.status,JSON.stringify(b))))'
```

Expect `200 {"dry":true,"signups":…,"unconfirmed":…,"unfinished":…,"checkouts":…}`.
`"checkouts":null` means the container could not read Stripe (check `STRIPE_SECRET_KEY`).
`503` means a database read failed or the mail settings are missing.

## 2. Render and enable the timer

```sh
cd /path/to/the/release   # it holds deploy/vps and vercel.json
PMRFP_CRON_CONTAINER="$C" PMRFP_CRON_PORT=4323 node deploy/vps/render-cron-units.mjs /tmp/pmrfp-digest-unit /api/cron/signup-digest
install -m 0644 /tmp/pmrfp-digest-unit/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pmrfp-cron-signup-digest.timer
systemctl list-timers pmrfp-cron-signup-digest.timer
```

The timer runs at 12:10 UTC Sunday to Friday: 7:10 a.m. in Toronto in winter, 8:10 in summer.

## 3. Only if Rishon asks: one catch-up email

`?hours=N` (1 to 336) sets the period for one manual run, for example the last 10 days:

```sh
docker exec "$C" node -e 'fetch("http://127.0.0.1:4323/api/cron/signup-digest?hours=240",{headers:{authorization:"Bearer "+process.env.CRON_SECRET,host:"pmrfp.com","x-forwarded-host":"pmrfp.com","x-forwarded-proto":"https","x-forwarded-port":"443"}}).then(r=>r.json().then(b=>console.log(r.status,JSON.stringify(b))))'
```

## Check and stop

```sh
journalctl -u pmrfp-cron-signup-digest --since today | grep 'PMRFP cron HTTP'
```

`HTTP 200 {"sent":true,"signups":3}` is a sent email; `{"sent":false,"signups":0}` is a quiet day.
Any other status is a failure (the run exits 1).

Stop it with `systemctl disable --now pmrfp-cron-signup-digest.timer`, or set
`PMRFP_SIGNUP_DIGEST=off` in the app env.
