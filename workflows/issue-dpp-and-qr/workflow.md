---
slug: issue-dpp-and-qr
title: Issue a UNTP Digital Product Passport and show its QR code
summary: Issue a UNTP Digital Product Passport from a UNTP member wallet through one dialog that also publishes it as the wallet's dpp link, then display the printable QR code of its public page plus the same verification a scanner of that code gets. The issue card opens on an overview of the passports already issued, each linked to its public page.
---

# Issue a UNTP Digital Product Passport and show its QR code

Runs in a UNTP member wallet: a wallet with a `did:web` that self-issues UNTP Digital Product Passports through a `dpp-issuer` (credential type `VerifiableCredential,DigitalProductPassport`, `jwt_vc_vcdm`) and is anchored by its UNTP registrar. The wallet is the one the workflow is opened from.

The workflow UI **Issue a Digital Product Passport and print its QR code** is the whole interface. Its **Issue and publish** card has two tabs, with **Issued passports** (the overview) open first and **Issue & publish** (the dialog that issues a new one) second. Below the card the QR code and its verification follow the passport that was just issued.

Public pages of a published passport are pages of the NEXUS app the workflow runs in, at `/p/{walletId}/{credentialId}` — the page the QR code encodes and the one the overview links to.

## Step 1 — Read the wallet's publishing readiness

Run function `check-publishing-readiness` (read-only, triggered by `onLoad` when the UI opens and by its Refresh wallet status button). It returns the wallet name, its DID, whether a Digital Product Passport issuer is configured, whether the wallet is anchored by a trusted registrar, the registrars it trusts, and how many passports it has already published.

The UI shows `statusTitle` and `headline` in an `Alert` (severity from `severity`) and `details` as a Markdown bullet list. `ready` gates the issue button: while it is false the button is disabled and `headline` explains why.

## Step 2 — Overview tab: the passports already issued

The **Issued passports** tab (the default tab) runs function `list-issued-passports` (read-only, on opening the tab and from its Refresh list button). It reads the wallet's issued `VerifiableCredential,DigitalProductPassport` credentials (the 12 most recent) and joins them with the wallet's UNTP links, so each passport shows its status, issue date and — when published — a link to its public page, `/p/{walletId}/{credentialId}`, relative so it opens on the same NEXUS. It returns `total`, `publishedCount`, `severity`, `headline`, `items` and `details` (a Markdown bullet list of the passports, with their links).

The UI shows `headline` in an `Alert` (severity from `severity`) and `details` as text.

## Step 3 — Issue tab: issue and publish a new passport

`CredentialIssuanceModal` with `credentialTypeId` `VerifiableCredential,DigitalProductPassport`, `resultPath` `/issued`, label "Issue and publish passport". The dialog opens directly from the button and collects the whole passport: product name, identifier and its scheme, granularity with the batch or serial number, category and its classification scheme, production facility and country, the performance claims with their metric, unit and conformity topic, expiry date and evidence links.

On completion it publishes the issued passport as the wallet's UNTP `dpp` link, so the passport gets a public page. Re-open the overview tab to see it listed.

## Step 4 — Print the QR code

`DppQrCode` with `credentialId` = `/issued/credentialId`, shown as soon as `/issued/issued` is true. It shows the QR code of the passport's public page with Download SVG / Download PNG and the page link, so the code can be printed on the product. Anyone who scans it sees the passport, checked and rendered, without signing in.

## Step 5 — Check what a scanner sees

`DppVerification` with `credentialId` = `/issued/credentialId`, `resultPath` `/dppCheck`, and `onComplete` running `summarize-check` with `check` = `/dppCheck` into `/scanSummary`. It repeats the checks the public page runs: signature, validity period, revocation, schema, JSON-LD terms, issued by the wallet that published it, and still published by its issuer. `summarize-check` turns the outcome into a plain-language `Alert` headline; the component itself lists each check.

## Step 6 — Anchor the wallet, only if it is not anchored

While `check-publishing-readiness` reports `anchored` false, the UI shows the anchor card: `UntpDiaAcceptModal` for the registrar's offer link and PIN, `resultPath` `/anchor`; on success it re-runs `check-publishing-readiness`. Without a Digital Identity Anchor every other UNTP member refuses to trust the issuer DID of the passport, so the QR code would not verify elsewhere.

## Result

A published Digital Product Passport, its printable QR code, the public page link to share, an overview of every passport this wallet has issued, and a verification report of exactly what a scanner of that code sees.

## Functions

- `check-publishing-readiness` (walletId) — read-only readiness report.
- `list-issued-passports` (walletId) — read-only overview of the passports issued from the wallet.
- `summarize-check` (check) — formats the `DppVerification` outcome for the user.
