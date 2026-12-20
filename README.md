# nexus-workflow-repository

Public repository of Triveria NEXUS Workflows.

Each workflow is a Markdown file with YAML frontmatter, stored under
[`workflows/`](workflows/), or a package: the same file together with the
workflow's functions and screens, so that it runs as soon as it is imported. The repository is published to GitHub Pages as a
small static site: a homepage listing every workflow, and a per-workflow page
that renders the frontmatter (title, summary, questions) and the Markdown body.
Each workflow page has an **Import to NEXUS** button that opens the workflow
directly in the NEXUS environment selected from the dropdown in the header
(Dev or Public Test).

## Adding a new workflow

1. Add a new `workflows/<slug>.md` file, following the frontmatter shape in
   [`workflows/pcf-workflow.md`](workflows/pcf-workflow.md) (`slug`, `title`,
   `summary`, and an optional `questions` list).
2. Push to `main`. The `Deploy GitHub Pages` GitHub Action regenerates
   `workflows/data.json` (the file the site fetches at runtime) and publishes
   the site automatically.

## Adding a workflow package

A workflow whose steps call functions, or that has screens, is published as a
package, so the import brings them along. A package is a folder named after
the workflow's slug:

```
workflows/<slug>/
  workflow.md              # the workflow document; its slug must be <slug>
  functions/<name>.yaml    # name, description, parameters
  functions/<name>.cel     # the function's script
  uis/<name>.json          # name, description, components, dataModel
```

1. In NEXUS, open **Workflows**, click a workflow's download button and choose
   **Package (.zip)**. Unzip it into `workflows/`: it unpacks to exactly this
   folder.
2. Run `npm run build`. It checks the folder and writes `workflows/<slug>.zip`.
3. Commit the folder **and** the zip. The **Import to NEXUS** link reads the zip
   from the repository (`raw.githubusercontent.com`), the source NEXUS trusts,
   so it has to be committed, not only built. The zip is reproducible: building
   the same files always gives the same bytes. The `Validate` check fails a
   pull request whose zip is missing or out of date.

NEXUS shows the package's functions and screens, and what each function does
in a wallet, before it creates anything. The build checks a package's layout
and the limits NEXUS reads it with:
- at most 3 MiB zipped, 50 functions and 20 screens;
- each function has both its `.yaml` and its `.cel`;
- each screen is JSON with a `name` and `components`.

It cannot check the scripts themselves: NEXUS does that on import.

## Wallet and credential templates

This repository is the source of truth for the wallet configuration templates and
the credential templates used across Triveria NEXUS: tw-web-app (create wallet from
template, credential forms), the nexus-ai-backend knowledge base and the `twt` CLI.
Change a template here and nowhere else. The consumers are switching over to read
from here in [#1](https://github.com/triveria-com/nexus-workflow-repository/issues/1).

### Layout

| Kind | File | Identified by |
|---|---|---|
| Wallet | `wallets/<framework>/…/<slug>.json` | its path without `.json`, e.g. `noop/triveria_org` |
| Credential | `credentials/<slug>.json` | its `credentialTypeId`, e.g. `urn:triveria.io:organization-member-badge:1` |

- **Wallet templates** have a `name`, a `description`, a `summary`, and the wallet
  `config` sent to the wallet create call. Some also carry `localWalletData`, which is used by
  tw-web-app only. The top-level folder is the trust framework of `config.trustFramework`,
  lowercased (`ebsi`, `eudi`, `idtl`, `noop`), and may have subfolders.
- **Credential templates** have a `credentialTypeId`, `name`, `format`, `description`,
  a `summary`, an optional `schema` and display hints, and a `subjectDefinition` whose `form` and
  `display` are JSON documents serialized into strings.
- **`summary`** is a few sentences on what the template is for. For a wallet: its trust
  framework and network, and what it issues and verifies, with the credential types and
  issuance modes. For a credential: its type, format, schema, form groups and fields, and
  which wallet templates issue it. The nexus AI assistant searches templates by their
  summary (nexus-ai-backend ingests them into its knowledge base), so a vague summary is a
  template the assistant can't find. `description` is the short line shown in tw-web-app.
- **Credential file names** are derived from the type id: lowercased, with every run of
  characters other than `a-z` and `0-9` replaced by `-`. So `urn:triveria.io:organization-member-badge:1` is
  `credentials/urn-triveria-io-organization-member-badge-1.json`. Type ids contain `:` and `,`, which are not
  valid in file names everywhere. A derived name also lets a consumer find a template
  from its type id alone.

### Published URLs

The deploy publishes every template at its path, plus an index of each kind:

- https://workflows.nexus.triveria.io/wallets/index.json: `id`, `framework`, `name`,
  `description` and `path` of every wallet template
- https://workflows.nexus.triveria.io/credentials/index.json: `credentialTypeId`,
  `format`, `name`, `description` and `path` of every credential template
- `https://workflows.nexus.triveria.io/<path>`: a template itself, e.g.
  https://workflows.nexus.triveria.io/wallets/noop/triveria_org.json

The indexes are generated by the build and not committed. To read a template at a
specific commit, build its path from the id or the type id and fetch it from
`https://raw.githubusercontent.com/triveria-com/nexus-workflow-repository/<commit>/<path>`.

### Adding or changing a template

1. Add or edit the JSON file following the layout above.
2. Run `npm run validate`. The same checks run on every pull request, and the deploy
   refuses to publish an invalid template.

Templates are checked for structure: valid JSON, the required properties, the trust
framework folder and the credential file name. References between templates are checked
too, because the wallet service accepts a config with broken ones, so the problem only
shows up later, at issuance or verification:

- every credential type a wallet template issues or verifies has a credential template
  (`x509_certificate` excepted, tw-web-app defines it in code). A verifier's type is
  inferred the way tw-web-app infers it, so a JWT VC verifier that names only the last
  segment of a type chain resolves to the full chain.
- an issuer gated on a presentation (`issuerConfiguration.credentialVerifierId`) names a
  verifier the same template defines. Issuers with a custom authentication provider
  (`authnProviderUrl`) are exempt: their data comes from the provider.
- every claim a wallet template uses exists in the credential template's form: the claims
  an issuer discloses (`disclosableClaims`) or maps into the credential (the values of
  `issuerConfiguration.mapping`), and the claims a verifier requests from a credential it
  pins by `$.vct` or by DCQL `vct_values`. Each requested credential is checked against its
  own type. Nested JSONPaths, such as VCDM `$.vc.credentialSubject.…`, are not checked.

Each credential template's form must also be complete: every form item has a `key`,
`name`, `dataType` and `format`, and every `display` item renders a form item.

Whether the wallet service accepts a wallet config is not checked here. twt's `twt liveness` check in the dev and prod
pipelines creates wallets from `noop/triveria_org` and `noop/triveria_holder` and catches
that for those two.

## Local preview

```sh
npm install
npm run build      # generates workflows/data.json and the template indexes
npx serve .         # or any static file server; open the printed URL
```

## One-time repository setup

In **Settings → Pages**, set "Build and deployment" → **Source** to
**GitHub Actions**. The included workflow at
[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)
handles the rest on every push to `main`.
