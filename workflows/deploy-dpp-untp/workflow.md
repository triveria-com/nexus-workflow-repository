---
slug: deploy-dpp-untp
title: Deploy a UNTP DPP environment
summary: "Provisions a UNTP Digital Product Passport ecosystem in three UIs: Initiation creates the registrar wallet and the member template bound to its DID and switches on tenant enrollment; Member onboarding invites members, tracks who joined and offers each member its Digital Identity Anchor; Member verification confirms a member is anchored and trusted to issue passports. The tenant ID is passed in by the app from the owner profile and never asked for."
questions:
  - id: registrarName
    prompt: What name should the registrar sign its Digital Identity Anchors as?
    required: true
    hint: e.g. "North-East Logistics Registrar Authority" — appears as the registrar identity on every DIA.
  - id: memberTemplateName
    prompt: What should the member wallet template be called?
    required: true
    hint: e.g. "North-East Logistics Member" — the template whose configuration becomes the registrar's enrollment template.
---

## Deploy a UNTP DPP environment

Provisions a UNTP Digital Product Passport ecosystem: a registrar wallet that is the ecosystem's authority anchor, a member wallet template that trusts that registrar, tenant enrollment switched on for the registrar with that template, invitations sent and redeemed, and Digital Identity Anchors registered, offered and accepted so each member can issue trusted DPPs.

Three UIs split the work, in order:

- **1 · Initiation** — steps 1 to 4: create the registrar wallet and the member template, switch on tenant enrollment, then confirm the registrar's DID. Once the wallet is a registrar with invitations available, it shows *Initiation is done* and only the wallet details.
- **2 · Member onboarding** — steps 5 and 7: invite members, see who joined, and register a member and offer its Digital Identity Anchor.
- **3 · Member verification** — step 9: check that a member's DID is anchored and trusted to issue passports, and list the anchors this registrar issued.

Steps 6, 8 and 10 happen in the member's own wallet, so they have no UI.

**Order matters:** step 2 needs the DID created in step 1, step 3 needs the template from step 2, and the invitations in step 5 need the switch from step 3.

### 1. Create the registrar wallet
Create the wallet from a **fresh UNTP Registrar template** — trust framework `UNTP`, `walletKeyIdentifier: did`, `UNTP.role: registrar`, `UNTP.registrar.name` set to **{{registrarName}}**. No `credentialIssuers` entry is needed: the built-in `untp-dia` issuer exists because the wallet is a registrar.

Read the new wallet's `did:web` from its DID document (**1 · Initiation** prints it). **That DID is the authority anchor for the whole ecosystem** — the member template must name it. For the registrar's DIAs to count, its own DID must be a trusted registrar of the deployment, or be listed in each member's `UNTP.trustedRegistrars` (which is what step 2 does).

### 2. Create the member wallet template
Create the template **"{{memberTemplateName}}"** with `UNTP.trustedRegistrars` populated with the **registrar's DID from step 1**:

- `trustFramework: UNTP`, `walletKeyIdentifier: did`, `UNTP.role: member`
- `UNTP.trustedRegistrars: [{ did: <registrar DID>, name: "{{registrarName}}", domain: <registrar DID's host> }]`
- `UNTP.issuerPolicy`: `requireDia: true` for `DigitalProductPassport`, `DigitalTraceabilityEvent` and `DigitalConformityCredential`
- `credentialIssuers`: a **Digital Product Passport** issuer (`VerifiableCredential,DigitalProductPassport`, `jwt_vc_vcdm`, `IssuanceQueue`) so the member can publish its own DPPs

Because the registrar DID is written into this template, **recreate it if the registrar wallet is ever replaced** — a new registrar wallet gets a new `did:web` and the old template would point at a dead anchor.

### 3. Switch on tenant enrollment for the registrar
Enable tenant enrollment on the registrar wallet **with the member template from step 2 as its enrollment template**. Check it with `get_tenant_enrollment` and set it with `enable_tenant_enrollment` (wallet, templateId); calling it again changes the template. Until this is on, the wallet cannot create invitations at all.

This is the step that makes invited members trust this registrar: their wallet is built from the enrollment template, which already names the registrar's DID.

The tenant is **never typed in**: the app passes it in for every run, taken from the signed-in operator's own owner profile (`OwnerGet` on the Admin API, field `tenantId`). You must be a **Tenant Owner** of that tenant.

### 4. Confirm initiation
In **1 · Initiation**, press **Show wallet details**: it prints the DID, the UNTP role, the tenant, and whether invitations are available. When the wallet is a registrar and invitations are available, initiation is complete and the UI says so. `UntpRegistryList` additionally lists the registrars this wallet trusts and whether its own DID is one of them — the registrar should show **Trusted registrar** in its identity panel for third parties to accept its anchors.

### 5. Invite each member
In **2 · Member onboarding**, open **Invite wallet user**: give the member's future wallet a name and how long the invitation stays valid (1–30 days, 7 by default). Creating it produces a one-time **invitation link**, shown **only inside the dialog** — copy it there and pass it to the member out of band. Closing the dialog does not invalidate the link.

Press **Check invitations & members** (`tenant-members`) to see the wallets that joined the tenant, the invitations not redeemed yet, the anchors issued, and the anchor offers nobody accepted yet.

### 6. The member creates its wallet (in the member's wallet)
The member pastes the invitation link into **Create wallet from invitation**. That creates a wallet owned by them, in the tenant, built from the enrollment template — so it already trusts this registrar. An invitation works once; a used, expired or revoked one is refused.

### 7. Register each member and offer its DIA
In **2 · Member onboarding**, paste the member's `did:web` (from its identity panel) and its registered name, then press **Register & offer anchor**. The dialog makes the Digital Identity Anchor pending for the DID and offers it — **the QR code, link and PIN appear only inside the dialog**, so hand them to the member from there. Issuing directly without the member proving control of its DID is an opt-in inside the dialog, for closed pilots only.

Re-run **Check invitations & members** to see who is still listed as *offered an anchor, not accepted yet*.

### 8. Member accepts its DIA (in the member's wallet)
In the member wallet, open **Accept Digital Identity Anchor** and paste the offer link and PIN (or use the **Anchor** chip on the identity panel). The wallet verifies the DIA, publishes it as a `dia` link and sets `UNTP.isOnboarded = true`.

### 9. Verify the member
In **3 · Member verification**, paste the member's DID and press **Check anchor**: `VerifierDidVerify` with `credentialType: "DigitalProductPassport"` reports whether the DID is anchored to this registrar and satisfies the DPP issuer policy. **Show issued anchors** (`TfUntpDiaList`) lists every anchor this registrar issued and its status. Every member should read *Anchored and trusted*.

### 10. Member issues a Digital Product Passport (in the member's wallet)
In each anchored member wallet, self-issue a **DigitalProductPassport**. Because the member is anchored and trusts this registrar, other UNTP wallets following the chain *DPP → member DID → DIA → registrar* will trust it.

### Result
A running UNTP DPP environment: one registrar acting as the ecosystem's authority anchor, tenant enrollment enabled on it with a member template bound to its DID, member wallets enrolled into the tenant from that template, each anchored through a Digital Identity Anchor and able to issue trusted Digital Product Passports.
